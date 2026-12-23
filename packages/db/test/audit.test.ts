import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, beforeEach, test } from "node:test";
import { type DbActor, type Scope, createTestDatabase, createWorkspace, withScope } from "../src/index.ts";

let db: Awaited<ReturnType<typeof createTestDatabase>>, s: Scope, user: string;
const keys = () => [s.tenantId, s.regionId, s.countryCode], me = (): DbActor => ({ kind: "human", userId: user });
const verify = async () => (await withScope(db.app, s, me(), (c) => c.query("SELECT events::int AS events, broken_at::int AS broken FROM app.verify_audit()"))).rows[0];
const events = async () => (await withScope(db.app, s, me(), (c) => c.query("SELECT seq::int AS seq, action, detail, actor_kind, human_id FROM audit_log ORDER BY seq"))).rows;
/** What someone with full rights over the database could do. The rules are switched off, the edit is made, and the rules go back on. */
async function tamper(sql: string) {
  const c = await db.owner.connect();
  try { await c.query("ALTER TABLE audit_log DISABLE TRIGGER USER"); await c.query(sql, []); } finally { await c.query("ALTER TABLE audit_log ENABLE TRIGGER USER"); c.release(); }
}
const mine = () => `tenant_id = '${s.tenantId}'`;
async function rate(digits: number, reason: string | null = null) {
  return withScope(db.app, s, me(), async (c) => (await c.query("INSERT INTO fx_snapshots (tenant_id, region_id, country_code, base, quote, rate_digits, rate_scale, source, is_sample, as_of, reason) VALUES ($1,$2,$3,'USD','EGP',$4,2,'A bank run by Omar',false,'2026-11-02',$5) RETURNING fx_id", [...keys(), digits, reason])).rows[0].fx_id);
}
before(async () => { db = await createTestDatabase("audit"); });
after(() => db.close());
beforeEach(async () => {
  s = { tenantId: randomUUID(), regionId: "me-central", countryCode: "EG" };
  await createWorkspace(db.owner, s);
  user = await withScope(db.app, s, { kind: "system" }, async (c) => (await c.query("INSERT INTO users (tenant_id, region_id, country_code, email, display_name, role) VALUES ($1,$2,$3,'omar@example.test','Omar Sample','owner') RETURNING user_id", keys())).rows[0].user_id);
  await rate(5010); await rate(4980, "Paid out by another bank");
});

test("the chain of a workspace fits, and each event follows the one before", async () => {
  assert.deepEqual(await verify(), { events: 3, broken: null });
  assert.deepEqual((await events()).map((e) => [e.seq, e.action]), [[1, "person.joined"], [2, "rate.kept"], [3, "rate.kept"]]);
});
test("an event that was changed is found, even with the rules switched off", async () => {
  await tamper(`UPDATE audit_log SET detail = '{"rate":"99"}' WHERE ${mine()} AND seq = 2`);
  assert.deepEqual(await verify(), { events: 3, broken: 2 });
});
test("an event that was taken out is found", async () => {
  await tamper(`DELETE FROM audit_log WHERE ${mine()} AND seq = 2`);
  assert.equal((await verify()).broken, 3);
});
test("an event that was hashed again after a change breaks the next one", async () => {
  await tamper(`UPDATE audit_log SET action = 'entry.locked' WHERE ${mine()} AND seq = 2`);
  await tamper(`UPDATE audit_log a SET sha256 = app.audit_hash(a) WHERE ${mine()} AND seq = 2`);
  assert.equal((await verify()).broken, 3);
});
test("an ordinary role cannot change, remove or invent an event", async () => {
  for (const sql of ["UPDATE audit_log SET action = 'x'", "DELETE FROM audit_log"]) await assert.rejects(withScope(db.app, s, me(), (c) => c.query(sql)), /permission denied/);
  await assert.rejects(db.owner.query("DELETE FROM audit_log"), /APPEND_ONLY/);
  const other = (who: string | null, kind: string) => withScope(db.app, s, me(), (c) => c.query("INSERT INTO audit_log (tenant_id, region_id, country_code, action, actor_kind, human_id) VALUES ($1,$2,$3,'entry.locked',$4,$5)", [...keys(), kind, who]));
  await assert.rejects(other(randomUUID(), "human"), /AUDIT_ACTOR/);
  await assert.rejects(other(null, "system"), /AUDIT_ACTOR/);
});
test("twenty steps at once still make one chain", async () => {
  await Promise.all(Array.from({ length: 20 }, (_, i) => rate(4800 + i, "Another bank")));
  assert.deepEqual(await verify(), { events: 23, broken: null });
});
test("no name, email or free text goes into an event", async () => {
  await withScope(db.app, s, me(), async (c) => {
    const id = (await c.query("INSERT INTO confirmations (tenant_id, region_id, country_code, confirmed_by, entry_date, description, direction, amount_minor, currency, edited_fields) VALUES ($1,$2,$3,$4,'2026-11-03','Invoice for Omar','in',100000,'USD','{description,amount}') RETURNING confirmation_id", [...keys(), user])).rows[0].confirmation_id;
    assert.ok(id);
    await c.query("SELECT app.anonymize_user($1)", [user]);
  });
  const all = JSON.stringify(await events());
  assert.doesNotMatch(all, /omar|sample|another bank|invoice/i);
  assert.match(all, /"amount":\[null,"1000.00"\]/); assert.match(all, /"description":"changed"/);
  assert.equal((await verify()).broken, null, "a person who leaves does not break the chain");
});
test("events from before the chain get their place in it", async () => {
  // Rebuilds the state the migration finds, then runs its own backfill over it.
  const sql = (await import("node:fs")).readFileSync(new URL("../migrations/007_audit_chain.sql", import.meta.url), "utf8");
  await tamper(`UPDATE audit_log SET sha256 = '\\x00', previous_sha256 = NULL WHERE ${mine()}`);
  assert.equal((await verify()).broken, 1);
  await db.owner.query(sql.slice(sql.indexOf("ALTER TABLE audit_log DISABLE TRIGGER audit_log_append_only;"), sql.indexOf("ALTER TABLE audit_log ALTER COLUMN seq SET NOT NULL")));
  assert.deepEqual(await verify(), { events: 3, broken: null });
});
