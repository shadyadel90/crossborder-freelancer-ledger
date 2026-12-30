import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { type FxSnapshot, convert, exponentOf, money, parseRate, type Currency, CURRENCIES } from "@ledger/domain";
import { COUNTRIES } from "@ledger/domain/countries";
import { type DbActor, type Scope, createTestDatabase, createWorkspace, findLogin, withScope } from "../src/index.ts";

import { random } from "../../domain/test/random.ts";

let db: Awaited<ReturnType<typeof createTestDatabase>>;
const T1 = randomUUID(), T2 = randomUUID();
const eg: Scope = { tenantId: T1, regionId: "me-central", countryCode: "EG" };
const gb: Scope = { tenantId: T1, regionId: "eu-central", countryCode: "GB" };
const other: Scope = { tenantId: T2, regionId: "me-central", countryCode: "EG" };
const scopes = [eg, gb, other];
const system: DbActor = { kind: "system" };
const seeded = new Map<Scope, Awaited<ReturnType<typeof seed>>>();
const human = (s: Scope): DbActor => ({ kind: "human", userId: seeded.get(s)!.user });
const TABLES = ["workspaces", "users", "logins", "sessions", "documents", "extractions", "confirmations", "fx_snapshots", "ledger_entries", "audit_log", "ai_usage", "invitations", "entry_checks", "tax_choices", "suggestions_away", "help_requests", "reminder_settings", "calendar_links", "outbox", "payment_repeats"];
const cols = (s: Scope) => [s.tenantId, s.regionId, s.countryCode];
const pgCode = (code: string, text?: RegExp) => (e: unknown) => {
  const x = e as { code: string; message: string };
  return x.code === code && (!text || text.test(x.message));
};

async function seed(s: Scope) {
  const home = s.countryCode === "EG" ? "EGP" : "GBP";
  const user = await withScope(db.app, s, system, async (c) => (await c.query(
    "INSERT INTO users (tenant_id, region_id, country_code, email, display_name, phone_e164, role) VALUES ($1,$2,$3,'sample@example.test','Sample Person','+201000000000','owner') RETURNING user_id", cols(s))).rows[0].user_id as string);
  const asUser: DbActor = { kind: "human", userId: user };
  const doc = await withScope(db.app, s, asUser, async (c) => {
    await c.query("INSERT INTO logins VALUES (sha256(convert_to($4,'UTF8')),$1,$2,$3,$5)", [...cols(s), `${s.tenantId}${s.countryCode}`, user]);
    await c.query("INSERT INTO sessions VALUES ($1,$2,$3, sha256(convert_to($4,'UTF8')), $5, now() + interval '1 hour')", [...cols(s), randomUUID(), user]);
    return (await c.query("INSERT INTO documents (tenant_id, region_id, country_code, sha256, media_type, byte_size, storage_key, uploaded_by, delete_after) VALUES ($1,$2,$3,sha256('same bytes'),'text/csv',10,'k',$4,'2033-01-01') RETURNING document_id", [...cols(s), user])).rows[0].document_id as string;
  });
  const extraction = await withScope(db.extractor, s, { kind: "ai" }, async (c) => {
    await c.query("INSERT INTO ai_usage VALUES ($1,$2,$3,'2026-12-23',1,0,10)", cols(s));
    return (await c.query("INSERT INTO extractions (tenant_id, region_id, country_code, document_id, provider, mode, status, proposal, attempts, cost_micro_usd, cost_simulated) VALUES ($1,$2,$3,$4,'mock','mock','proposed','{}',1,10,true) RETURNING extraction_id", [...cols(s), doc])).rows[0].extraction_id as string;
  });
  const { confirmation, fx, entry } = await withScope(db.app, s, asUser, async (c) => {
    const confirmation = await confirm(c, s, user, extraction, 0, 100_000n);
    const fx = (await c.query("INSERT INTO fx_snapshots (tenant_id, region_id, country_code, base, quote, rate_digits, rate_scale, source, is_sample, as_of) VALUES ($1,$2,$3,'USD',$4,5005,2,'SAMPLE',true,now()) RETURNING fx_id", [...cols(s), home])).rows[0].fx_id as string;
    const entry = await lock(c, s, user, confirmation, fx, 5_005_000n, home);
    return { confirmation, fx, entry };
  });
  await withScope(db.app, s, asUser, (c) => c.query("INSERT INTO invitations (tenant_id, region_id, country_code, code_sha256, invited_by, expires_at) VALUES ($1,$2,$3, sha256(convert_to($4,'UTF8')), $5, now() + interval '1 day')", [...cols(s), randomUUID(), user]));
  await withScope(db.app, s, asUser, (c) => c.query("INSERT INTO tax_choices (tenant_id, region_id, country_code, tax_year, own_basis_points, chosen_by) VALUES ($1,$2,$3,2026,1500,$4)", [...cols(s), user]));
  await withScope(db.app, s, asUser, (c) => c.query("INSERT INTO suggestions_away (tenant_id, region_id, country_code, tax_year, suggestion_id, put_by) VALUES ($1,$2,$3,2026,'register',$4)", [...cols(s), user]));
  await withScope(db.app, s, asUser, (c) => c.query("INSERT INTO help_requests (tenant_id, region_id, country_code, language, tax_year, question, asked_by) VALUES ($1,$2,$3,'en',2026,'Synthetic words nobody else reads',$4)", [...cols(s), user]));
  await withScope(db.app, s, asUser, (c) => c.query("INSERT INTO reminder_settings (tenant_id, region_id, country_code, user_id, days_ahead) VALUES ($1,$2,$3,$4,7)", [...cols(s), user]));
  await withScope(db.app, s, asUser, (c) => c.query("INSERT INTO calendar_links (tenant_id, region_id, country_code, user_id, secret_sha256, language) VALUES ($1,$2,$3,$4,sha256(convert_to($5,'UTF8')),'en')", [...cols(s), user, `calendar ${s.tenantId}${s.countryCode}`]));
  await withScope(db.app, s, asUser, (c) => c.query("INSERT INTO payment_repeats (tenant_id, region_id, country_code, entry_id, said_by) VALUES ($1,$2,$3,$4,$5)", [...cols(s), entry, user]));
  await db.owner.query("INSERT INTO outbox (tenant_id, region_id, country_code, user_id, way, duty_id, tax_year, due_date, days_ahead, language) VALUES ($1,$2,$3,$4,'email','sample-return',2026,'2027-01-31',7,'en')", [...cols(s), user]);
  const viewer = await withScope(db.app, s, system, async (c) => (await c.query("INSERT INTO users (tenant_id, region_id, country_code, display_name, role) VALUES ($1,$2,$3,'Sample Accountant','viewer') RETURNING user_id", cols(s))).rows[0].user_id as string);
  await withScope(db.app, s, { kind: "human", userId: viewer }, (c) => c.query("INSERT INTO entry_checks (tenant_id, region_id, country_code, entry_id, state, checked_by) VALUES ($1,$2,$3,$4,'checked',$5)", [...cols(s), entry, viewer]));
  return { user, viewer, doc, extraction, confirmation, fx, entry, home };
}
type Q = { query: (sql: string, v?: unknown[]) => Promise<{ rows: any[]; rowCount: number | null }> };
const confirm = async (c: Q, s: Scope, user: string, extraction: string | null, line: number, minor: bigint, currency = "USD") =>
  (await c.query("INSERT INTO confirmations (tenant_id, region_id, country_code, extraction_id, line_index, confirmed_by, entry_date, description, direction, amount_minor, currency) VALUES ($1,$2,$3,$4,$5,$6,'2026-11-03','x','in',$7,$8) RETURNING confirmation_id",
    [...cols(s), extraction, line, user, minor, currency])).rows[0].confirmation_id as string;
const lock = async (c: Q, s: Scope, user: string, confirmation: string, fx: string, home: bigint, currency: string, corrects: string | null = null) =>
  (await c.query("INSERT INTO ledger_entries (tenant_id, region_id, country_code, confirmation_id, fx_id, home_minor, home_currency, locked_by, corrects_entry_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING entry_id",
    [...cols(s), confirmation, fx, home, currency, user, corrects])).rows[0].entry_id as string;

before(async () => {
  db = await createTestDatabase("iso");
  for (const s of scopes) await createWorkspace(db.owner, s);
  for (const s of scopes) seeded.set(s, await seed(s));
});
after(() => db.close());

test("the app roles are ordinary: no superuser, no bypass, own nothing", async () => {
  const roles = await db.owner.query("SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname IN ('ledger_app','ledger_extractor')");
  assert.equal(roles.rowCount, 2);
  assert.ok(roles.rows.every((r) => !r.rolsuper && !r.rolbypassrls));
  const owned = await db.owner.query("SELECT count(*)::int n FROM pg_tables WHERE tableowner IN ('ledger_app','ledger_extractor')");
  assert.equal(owned.rows[0].n, 0);
});
test("every table with a tenant column has forced row security", async () => {
  const r = await db.owner.query(`SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid
    WHERE a.attname = 'tenant_id' AND c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace`);
  assert.equal(r.rowCount, TABLES.length + 2, "tenants and entry_voids have tests of their own");
  for (const t of r.rows) assert.ok(t.relrowsecurity && t.relforcerowsecurity, t.relname);
});
for (const table of TABLES) {
  test(`${table}: each scope reads its own rows and no others`, async () => {
    for (const s of scopes) {
      const rows = await withScope(db.app, s, human(s), async (c) => (await c.query(`SELECT tenant_id, region_id, country_code FROM ${table}`)).rows);
      assert.ok(rows.length > 0, "own rows are visible");
      for (const r of rows) assert.deepEqual([r.tenant_id, r.region_id, r.country_code], cols(s));
    }
  });
}
test("with no scope set, every table reads as empty", async () => {
  for (const t of [...TABLES, "tenants", "effective_entries"]) assert.equal((await db.app.query(`SELECT 1 FROM ${t}`)).rowCount, 0, t);
});
test("an email finds its own workspace and no other, and the list cannot be read", async () => {
  const key = (s: Scope) => createHash("sha256").update(`${s.tenantId}${s.countryCode}`).digest();
  for (const s of scopes) assert.deepEqual((await findLogin(db.app, key(s)))?.scope, s);
  assert.equal(await findLogin(db.app, key({ ...eg, countryCode: "US" })), null);
  assert.equal((await db.app.query("SELECT 1 FROM logins")).rowCount, 0);
});
test("the app role can open a workspace only inside the scope it set", async () => {
  const mine = { ...eg, tenantId: randomUUID() }, theirs = { ...eg, tenantId: randomUUID() };
  await withScope(db.app, mine, system, (c) => createWorkspace(c, mine));
  await assert.rejects(withScope(db.app, mine, system, (c) => createWorkspace(c, theirs)), pgCode("42501", /row-level security/));
});
test("sign-in tries: some are free, then the wait doubles, and parallel tries count one by one", async () => {
  const count = async (who: string) => (await db.app.query("SELECT app.count_sign_in(sha256(convert_to($1,'UTF8')), 5) s", [who])).rows[0].s as number;
  const burst = await Promise.all(Array.from({ length: 30 }, () => count("burst")));
  assert.equal(burst.filter((s) => s === 0).length, 5);
  assert.ok(burst.every((s) => s >= 0 && s <= 60));
  for (let i = 0; i < 5; i++) assert.equal(await count("slow"), 0);
  for (const wait of [60, 120, 240, 480, 960, 1920, 3600, 3600]) {
    assert.equal(await count("slow"), wait);
    await db.owner.query("UPDATE sign_in_attempts SET wait_until = now() WHERE subject_sha256 = sha256('slow')");
    assert.equal(await count("slow"), 0, "one more try once the wait is over");
  }
  await db.owner.query("UPDATE sign_in_attempts SET wait_until = now(), last_at = now() - interval '61 minutes' WHERE subject_sha256 = sha256('slow')");
  assert.equal(await count("slow"), 0);
  assert.equal(await count("slow"), 0, "an hour without a try starts over");
});
test("a half-set scope reads as empty", async () => {
  for (const drop of ["tenantId", "regionId", "countryCode"] as const) {
    if (drop === "tenantId") continue; // covered by the no-scope case: an empty tenant is NULL
    const n = await withScope(db.app, { ...eg, [drop]: "" }, human(eg), async (c) => (await c.query("SELECT 1 FROM ledger_entries")).rowCount);
    assert.equal(n, 0, drop);
  }
});
test("same tenant, wrong region or country: nothing", async () => {
  for (const s of [{ ...eg, regionId: "eu-central" }, { ...eg, countryCode: "GB" }, { ...eg, regionId: "us-east", countryCode: "US" }]) {
    assert.equal(await withScope(db.app, s, human(eg), async (c) => (await c.query("SELECT 1 FROM documents")).rowCount), 0);
  }
});
test("guessing another tenant's ids finds nothing", async () => {
  const theirs = seeded.get(other)!;
  await withScope(db.app, eg, human(eg), async (c) => {
    assert.equal((await c.query("SELECT 1 FROM ledger_entries WHERE entry_id = $1", [theirs.entry])).rowCount, 0);
    assert.equal((await c.query("SELECT 1 FROM documents WHERE document_id = $1", [theirs.doc])).rowCount, 0);
    assert.equal((await c.query("UPDATE documents SET state = 'deleted' WHERE document_id = $1", [theirs.doc])).rowCount, 0);
    assert.equal((await c.query("DELETE FROM sessions WHERE user_id = $1", [theirs.user])).rowCount, 0);
  });
});
test("writing a row into another scope is refused", async () => {
  for (const target of [gb, other]) {
    await assert.rejects(withScope(db.app, eg, system, (c) => c.query(
      "INSERT INTO users (tenant_id, region_id, country_code, role) VALUES ($1,$2,$3,'owner')", cols(target))), pgCode("42501", /row-level security/));
  }
});
test("an entry cannot point at another tenant's confirmation or rate", async () => {
  const mine = seeded.get(eg)!, theirs = seeded.get(other)!;
  await assert.rejects(withScope(db.app, eg, human(eg), (c) => lock(c, eg, mine.user, theirs.confirmation, mine.fx, 1n, "EGP")), /NOT_CONFIRMED/);
  await assert.rejects(withScope(db.app, eg, human(eg), (c) => lock(c, eg, mine.user, mine.confirmation, theirs.fx, 1n, "EGP")), /NOT_CONFIRMED/);
});
test("the same bytes are a duplicate inside one scope, and not across scopes", async () => {
  const me = seeded.get(eg)!;
  const insert = (s: Scope, u: string) => withScope(db.app, s, human(s), (c) => c.query(
    "INSERT INTO documents (tenant_id, region_id, country_code, sha256, media_type, byte_size, storage_key, uploaded_by, delete_after) VALUES ($1,$2,$3,sha256('same bytes'),'text/csv',10,'k2',$4,'2033-01-01')", [...cols(s), u]));
  await assert.rejects(insert(eg, me.user), pgCode("23505"));
});
test("scope does not leak to the next user of a pooled connection", async () => {
  for (let i = 0; i < 20; i++) {
    await withScope(db.app, scopes[i % 3]!, human(scopes[i % 3]!), (c) => c.query("SELECT 1"));
    assert.equal((await db.app.query("SELECT 1 FROM ledger_entries")).rowCount, 0);
  }
});
test("concurrent work in three scopes stays separate", async () => {
  await Promise.all(Array.from({ length: 60 }, (_, i) => {
    const s = scopes[i % 3]!;
    return withScope(db.app, s, human(s), async (c) => {
      const r = await c.query("SELECT DISTINCT tenant_id, country_code FROM ledger_entries");
      assert.deepEqual(r.rows, [{ tenant_id: s.tenantId, country_code: s.countryCode }]);
    });
  }));
});
test("a workspace cannot sit in a region its country is not assigned to", async () => {
  await assert.rejects(db.owner.query("INSERT INTO workspaces VALUES ($1,'us-east','EG','africa.eg.x')", [T1]), pgCode("23503"));
});

test("the model role cannot confirm, lock, store a rate or read people", async () => {
  const me = seeded.get(eg)!;
  const attempts = [
    (c: Q) => confirm(c, eg, me.user, me.extraction, 5, 1n),
    (c: Q) => lock(c, eg, me.user, me.confirmation, me.fx, 1n, "EGP"),
    (c: Q) => c.query("INSERT INTO fx_snapshots DEFAULT VALUES"),
    (c: Q) => c.query("SELECT * FROM users"),
    (c: Q) => c.query("SELECT * FROM ledger_entries"),
    (c: Q) => c.query("UPDATE documents SET state = 'accepted'"),
  ];
  // Even claiming to be a person does not help: the role has no privilege.
  for (const a of attempts) for (const actor of [{ kind: "ai" }, human(eg)] as DbActor[]) {
    await assert.rejects(withScope(db.extractor, eg, actor, a as never), pgCode("42501", /permission denied/));
  }
});
test("the app role cannot write model output", async () => {
  await assert.rejects(withScope(db.app, eg, human(eg), (c) => c.query("INSERT INTO extractions (provider) VALUES ('x')")), pgCode("42501"));
});
test("confirming and locking need a person, and the row must name that person", async () => {
  const me = seeded.get(eg)!;
  for (const actor of [{ kind: "ai" }, system] as DbActor[]) {
    await assert.rejects(withScope(db.app, eg, actor, (c) => confirm(c, eg, me.user, null, 0, 1n)), /HUMAN_REQUIRED/);
    await assert.rejects(withScope(db.app, eg, actor, (c) => lock(c, eg, me.user, me.confirmation, me.fx, 1n, "EGP")), /HUMAN_REQUIRED/);
  }
  await assert.rejects(withScope(db.app, eg, { kind: "human", userId: randomUUID() }, (c) => confirm(c, eg, me.user, null, 0, 1n)), /names someone else/);
});
test("an entry without a confirmation is refused", async () => {
  const me = seeded.get(eg)!;
  await assert.rejects(withScope(db.app, eg, human(eg), (c) => lock(c, eg, me.user, randomUUID(), me.fx, 1n, "EGP")), /NOT_CONFIRMED/);
});
test("a home amount that is one unit off is refused", async () => {
  const me = seeded.get(eg)!;
  await assert.rejects(withScope(db.app, eg, human(eg), async (c) => lock(c, eg, me.user, await confirm(c, eg, me.user, null, 0, 100_000n), me.fx, 5_005_001n, "EGP")), /AMOUNT_MISMATCH/);
});
test("a rate for another currency is refused", async () => {
  const me = seeded.get(eg)!;
  await assert.rejects(withScope(db.app, eg, human(eg), async (c) => lock(c, eg, me.user, await confirm(c, eg, me.user, null, 0, 100n, "EUR"), me.fx, 5005n, "EGP")), /FX_MISMATCH/);
});
test("locked entries and their evidence are never changed, even by the owner", async () => {
  for (const t of ["ledger_entries", "confirmations", "fx_snapshots", "extractions", "audit_log", "entry_checks", "payment_repeats"]) {
    await assert.rejects(db.owner.query(`DELETE FROM ${t}`), pgCode("55000", /APPEND_ONLY/), t);
    await assert.rejects(db.owner.query(`TRUNCATE ${t} CASCADE`), pgCode("55000", /APPEND_ONLY/), t);
  }
  await assert.rejects(db.owner.query("UPDATE ledger_entries SET home_minor = 1"), /APPEND_ONLY/);
});
test("a correction is a new entry, once per entry, and only the newest counts", async () => {
  const me = seeded.get(eg)!;
  await withScope(db.app, eg, human(eg), async (c) => {
    await lock(c, eg, me.user, await confirm(c, eg, me.user, null, 0, 90_000n), me.fx, 4_504_500n, "EGP", me.entry);
    const rows = (await c.query("SELECT home_minor FROM effective_entries")).rows;
    assert.deepEqual(rows, [{ home_minor: 4_504_500n }]);
    assert.equal((await c.query("SELECT 1 FROM ledger_entries")).rowCount, 2);
  });
  await assert.rejects(withScope(db.app, eg, human(eg), async (c) => lock(c, eg, me.user, await confirm(c, eg, me.user, null, 0, 1n), me.fx, 50n, "EGP", me.entry)), pgCode("23505"));
});
test("the audit log names the person and the model that helped", async () => {
  const rows = await withScope(db.app, gb, human(gb), async (c) => (await c.query("SELECT action, actor_kind, human_id, assisted_by FROM audit_log WHERE action IN ('fields.confirmed', 'entry.locked') ORDER BY audit_id")).rows);
  assert.deepEqual(rows, ["fields.confirmed", "entry.locked"].map((action) => ({ action, actor_kind: "human", human_id: seeded.get(gb)!.user, assisted_by: "mock" })));
});
test("anonymising clears personal fields and keeps the ledger", async () => {
  const me = seeded.get(other)!;
  await withScope(db.app, other, human(other), async (c) => {
    await c.query("SELECT app.anonymize_user($1)", [me.user]);
    const u = (await c.query("SELECT email, display_name, phone_e164, password_hash FROM users WHERE user_id = $1", [me.user])).rows[0];
    assert.deepEqual(Object.values(u), [null, null, null, null]);
    assert.equal((await c.query("SELECT 1 FROM ledger_entries WHERE locked_by = $1", [me.user])).rowCount, 1);
  });
});
test("the database and the domain engine convert to the same minor unit, 2,000 random cases", async () => {
  const pick = random(2026);
  const at = "2026-01-01";
  for (let i = 0; i < 2000; i++) {
    const base = CURRENCIES[pick(CURRENCIES.length)] as Currency, quote = CURRENCIES[pick(CURRENCIES.length)] as Currency;
    const rate = `${pick(200)}.${String(1 + pick(9999)).padStart(4, "0")}`;
    const fx: FxSnapshot = { id: "r", base, quote, ...parseRate(rate), source: "SAMPLE", isSample: true, asOf: at, capturedAt: at };
    const minor = BigInt(pick(1e9));
    const r = await db.owner.query(`SELECT round($1::numeric * $2::numeric * (10::numeric ^ (SELECT exponent FROM currencies WHERE code = $4)) / (10::numeric ^ ((SELECT exponent FROM currencies WHERE code = $3) + 4)))::bigint v`, [minor, fx.rateDigits, base, quote]);
    assert.equal(r.rows[0].v, convert(money(minor, base), fx).minor, `${minor} ${base}->${quote} @${rate}`);
  }
});
test("a void needs the person who makes it, stays for good, and keeps the entry out of every total", async () => {
  const me = seeded.get(gb)!;
  const put = (c: Q, by: string, entry = me.entry) => c.query("INSERT INTO entry_voids (tenant_id, region_id, country_code, entry_id, reason, voided_by) VALUES ($1,$2,$3,$4,'typed twice',$5)", [...cols(gb), entry, by]);
  for (const actor of [{ kind: "ai" }, system] as DbActor[]) await assert.rejects(withScope(db.app, gb, actor, (c) => put(c, me.user)), /HUMAN_REQUIRED/);
  await assert.rejects(withScope(db.app, gb, human(gb), (c) => put(c, randomUUID())), /HUMAN_REQUIRED/);
  await assert.rejects(withScope(db.extractor, gb, human(gb), (c) => put(c, me.user)), pgCode("42501", /permission denied/));
  await assert.rejects(withScope(db.app, eg, human(eg), (c) => put(c, me.user)), pgCode("42501"));
  const counted = () => withScope(db.app, gb, human(gb), async (c) => (await c.query("SELECT 1 FROM effective_entries WHERE entry_id = $1", [me.entry])).rowCount);
  assert.equal(await counted(), 1);
  await withScope(db.app, gb, human(gb), (c) => put(c, me.user));
  assert.equal(await counted(), 0);
  await withScope(db.app, gb, human(gb), async (c) => assert.equal((await c.query("SELECT 1 FROM ledger_entries WHERE entry_id = $1", [me.entry])).rowCount, 1, "the entry stays"));
  await assert.rejects(withScope(db.app, gb, human(gb), async (c) => lock(c, gb, me.user, await confirm(c, gb, me.user, null, 0, 1n), me.fx, 50n, "GBP", me.entry)), /ALREADY_VOIDED/);
  assert.equal(await withScope(db.app, eg, human(eg), async (c) => (await c.query("SELECT 1 FROM entry_voids")).rowCount), 0, "another scope sees none");
  assert.equal((await db.app.query("SELECT 1 FROM entry_voids")).rowCount, 0, "and no scope sees none");
  for (const sql of ["DELETE FROM entry_voids", "UPDATE entry_voids SET reason = 'x'", "TRUNCATE entry_voids"]) await assert.rejects(db.owner.query(sql), pgCode("55000", /APPEND_ONLY/), sql);
});
test("the database has the currencies and the countries of the files, and no others", async () => {
  const currencies = (await db.owner.query("SELECT code, exponent FROM currencies ORDER BY code")).rows.map((r) => [r.code, r.exponent]);
  assert.deepEqual(currencies, [...CURRENCIES].sort().map((c) => [c, exponentOf(c)]));
  const countries = (await db.owner.query("SELECT country_code, region_id, home_currency FROM countries ORDER BY country_code")).rows.map((r) => [r.country_code, r.region_id, r.home_currency]);
  assert.deepEqual(countries, Object.entries(COUNTRIES).sort(([a], [b]) => (a < b ? -1 : 1)).map(([c, r]) => [c, r.region, r.currency]));
});
test("a tax choice is the owner's own, is one thing at a time, and is never changed", async () => {
  const me = seeded.get(eg)!, theirs = seeded.get(other)!;
  const put = (actor: DbActor, by: string, scheme: string | null, own: number | null, s = eg) => withScope(db.app, eg, actor, (c) => c.query(
    "INSERT INTO tax_choices (tenant_id, region_id, country_code, tax_year, scheme_id, own_basis_points, chosen_by) VALUES ($1,$2,$3,2025,$4,$5,$6)", [...cols(s), scheme, own, by]));
  await put(human(eg), me.user, "simplified", null);
  await put(human(eg), me.user, null, 0);
  await put(human(eg), me.user, null, null);
  await assert.rejects(put(human(eg), me.user, "simplified", 100), pgCode("23514"));
  for (const own of [-1, 10_001]) await assert.rejects(put(human(eg), me.user, null, own), pgCode("23514"));
  for (const [actor, by] of [[system, me.user], [{ kind: "ai" }, me.user], [human(eg), me.viewer], [{ kind: "human", userId: me.viewer }, me.viewer], [human(eg), theirs.user]] as [DbActor, string][]) await assert.rejects(put(actor, by, null, 100), /HUMAN_REQUIRED/);
  await assert.rejects(put(human(eg), me.user, null, 100, other), pgCode("42501"));
  for (const sql of ["UPDATE tax_choices SET own_basis_points = 1", "DELETE FROM tax_choices"]) {
    await assert.rejects(withScope(db.app, eg, human(eg), (c) => c.query(sql)), pgCode("42501"));
    await assert.rejects(withScope(db.owner, eg, human(eg), (c) => c.query(sql)), /APPEND_ONLY/);
  }
  const said = await withScope(db.app, eg, human(eg), async (c) => (await c.query("SELECT detail FROM audit_log WHERE action = 'tax.chosen' ORDER BY seq")).rows.map((r) => r.detail));
  assert.deepEqual(said, [{ year: 2026, scheme: null, percent: "15" }, { year: 2025, scheme: "simplified", percent: null }, { year: 2025, scheme: null, percent: "0" }, { year: 2025, scheme: null, percent: null }]);
});
test("the rules are noted for each tax year, and an old note without a year counts for the years before it", async () => {
  const s: Scope = { ...eg, tenantId: randomUUID() }, year = new Date().getUTCFullYear();
  await createWorkspace(db.owner, s);
  await withScope(db.app, s, system, async (c) => {
    const noted = async (y: number) => (await c.query("SELECT app.noted_rules($1) AS v", [y])).rows[0].v;
    const note = (v: string, y: number) => c.query("SELECT app.note_rules($1, $2)", [v, y]);
    await c.query("SELECT app.note_rules('old 1')");
    assert.deepEqual([await noted(year - 1), await noted(year), await noted(year + 1)], ["old 1", "old 1", null]);
    await note("new 1", year); await note("new 1", year); await note("old 1", year - 1); await note("next 1", year + 1);
    assert.deepEqual([await noted(year - 1), await noted(year), await noted(year + 1)], ["old 1", "new 1", "next 1"]);
    const { rows } = await c.query("SELECT detail FROM audit_log WHERE action = 'rules.used' ORDER BY seq");
    assert.deepEqual(rows.map((r) => r.detail), [{ was: null, is: "old 1" }, { was: "old 1", is: "new 1", year }, { was: null, is: "next 1", year: year + 1 }]);
  });
});
test("only the owner puts a suggestion away, and it is never changed", async () => {
  const me = seeded.get(eg)!, put = (actor: DbActor, by: string) => withScope(db.app, eg, actor, (c) => c.query("INSERT INTO suggestions_away (tenant_id, region_id, country_code, tax_year, suggestion_id, put_by) VALUES ($1,$2,$3,2025,'vat',$4)", [...cols(eg), by]));
  for (const [actor, by] of [[system, me.user], [{ kind: "human", userId: me.viewer }, me.viewer], [human(eg), me.viewer], [human(eg), seeded.get(other)!.user]] as [DbActor, string][]) await assert.rejects(put(actor, by), /HUMAN_REQUIRED/);
  for (const sql of ["UPDATE suggestions_away SET tax_year = 2025", "DELETE FROM suggestions_away"]) {
    await assert.rejects(withScope(db.app, eg, human(eg), (c) => c.query(sql)), pgCode("42501"));
    await assert.rejects(withScope(db.owner, eg, human(eg), (c) => c.query(sql)), /APPEND_ONLY/);
  }
});
test("the product's role reads no list of accountants and no signature, and learns only of the one offered to its workspace", async () => {
  const hash = await staffAdds("iso@staff.test"), as = (s: Scope, sql: string, v: unknown[] = []) => withScope(db.app, s, human(s), async (c) => (await c.query(sql, v)).rows);
  for (const t of ["accountants", "rule_signatures", "app.request_rows", "app.accountant_rows", "app.country_counts"]) for (const p of [db.app, db.admin, db.extractor]) await assert.rejects(p.query(`SELECT 1 FROM ${t}`), /permission denied/, t);
  await assert.rejects(db.admin.query("SELECT 1 FROM help_requests"), /permission denied/);
  await assert.rejects(db.app.query("SELECT app.staff_offer($1, $1)", [randomUUID()]), /permission denied/);
  const { rows: [r] } = await db.owner.query("SELECT request_id FROM help_requests WHERE tenant_id = $1 AND country_code = 'EG'", [T1]);
  await hash.offer(r.request_id);
  assert.deepEqual((await as(eg, "SELECT name, sample FROM app.offered_accountant($1)", [r.request_id])), [{ name: "Sample accountant", sample: true }]);
  for (const s of [gb, other]) assert.deepEqual(await as(s, "SELECT name FROM app.offered_accountant($1)", [r.request_id]), [], "another workspace learns nothing");
  assert.equal((await db.app.query("SELECT 1 FROM app.offered_accountant($1)", [r.request_id])).rowCount, 0, "and no scope learns nothing");
});
test("a request takes only the steps its owner may take, and only in its own workspace", async () => {
  const me = seeded.get(eg)!, set = (actor: DbActor, state: string, s = eg) => withScope(db.app, s, actor, (c) => c.query("UPDATE help_requests SET state = $1 WHERE tenant_id = $2 AND country_code = 'EG'", [state, T1]));
  await assert.rejects(set({ kind: "human", userId: me.viewer }, "accepted"), /HUMAN_REQUIRED/);
  await assert.rejects(set({ kind: "ai" }, "closed"), /HELP_STEP/);
  assert.equal((await set(human(other), "closed", other)).rowCount, 0);
  await assert.rejects(withScope(db.app, eg, human(eg), (c) => c.query("UPDATE help_requests SET question = 'x'")), pgCode("42501", /permission denied/));
  await assert.rejects(withScope(db.app, eg, human(eg), (c) => c.query("UPDATE help_requests SET accountant_id = NULL")), pgCode("42501", /permission denied/));
  await set(human(eg), "accepted"); await assert.rejects(set(human(eg), "open"), /HELP_STEP/); await set(human(eg), "closed");
  await assert.rejects(set(human(eg), "open"), /HELP_STEP/);
  const said = await withScope(db.app, eg, human(eg), async (c) => (await c.query("SELECT action, actor_kind, detail FROM audit_log WHERE action LIKE 'help.%' ORDER BY seq")).rows);
  assert.deepEqual(said.map((e) => [e.action, e.actor_kind]), [["help.asked", "human"], ["help.offered", "staff"], ["help.accepted", "human"], ["help.closed", "human"]]);
  assert.doesNotMatch(JSON.stringify(said), /Synthetic words/);
});
test("reminders and calendar links belong to one person, and a link can only end", async () => {
  const me = seeded.get(eg)!, viewer: DbActor = { kind: "human", userId: me.viewer }, run = (actor: DbActor, sql: string, v: unknown[] = [], s = eg) => withScope(db.app, s, actor, (c) => c.query(sql, v));
  const set = "INSERT INTO reminder_settings (tenant_id, region_id, country_code, user_id, web) VALUES ($1,$2,$3,$4,false)", link = "INSERT INTO calendar_links (tenant_id, region_id, country_code, user_id, secret_sha256, language) VALUES ($1,$2,$3,$4,sha256(gen_random_uuid()::text::bytea),'ar')";
  for (const actor of [viewer, system, { kind: "ai" }, { kind: "staff" } as never] as DbActor[]) for (const t of ["reminder_settings", "calendar_links"]) assert.equal((await run(actor, `SELECT 1 FROM ${t}`)).rowCount, 0, "nobody else in the workspace sees them");
  for (const sql of [set, link]) for (const [actor, by] of [[viewer, me.user], [system, me.user], [human(eg), me.viewer], [human(eg), seeded.get(other)!.user]] as [DbActor, string][]) await assert.rejects(run(actor, sql, [...cols(eg), by]), pgCode("42501", /row-level security/));
  await run(viewer, set, [...cols(eg), me.viewer]);
  await assert.rejects(run(human(eg), link, [...cols(eg), me.user]), pgCode("23505"), "one live link for each person");
  await assert.rejects(run(human(eg), "UPDATE reminder_settings SET days_ahead = 2"), pgCode("23514")); await assert.rejects(run(human(eg), "UPDATE reminder_settings SET days_ahead = NULL, web = true"), pgCode("23514"));
  for (const sql of ["DELETE FROM calendar_links", "DELETE FROM reminder_settings", "UPDATE calendar_links SET language = 'ar'", "UPDATE calendar_links SET secret_sha256 = sha256('x')"]) await assert.rejects(run(human(eg), sql), pgCode("42501", /permission denied/), sql);
  const found = () => db.app.query("SELECT * FROM app.calendar_of(sha256(convert_to($1,'UTF8')))", [`calendar ${T1}EG`]);
  assert.deepEqual((await found()).rows, [{ country_code: "EG", language: "en", days_ahead: 7 }], "the holder learns no id");
  assert.equal((await run(human(eg), "UPDATE calendar_links SET ended_at = now() WHERE ended_at IS NULL")).rowCount, 1); assert.equal((await found()).rowCount, 0);
  for (const v of ["NULL", "now()"]) await assert.rejects(run(human(eg), `UPDATE calendar_links SET ended_at = ${v}`), /APPEND_ONLY/);
  await assert.rejects(db.owner.query("DELETE FROM calendar_links"), /APPEND_ONLY/);
  const said = (await run(human(eg), "SELECT action, detail FROM audit_log WHERE action ~ '^(reminders|calendar)' AND human_id = $1 ORDER BY seq", [me.user])).rows;
  assert.deepEqual(said, ["reminders.changed", "calendar.made", "calendar.ended"].map((action) => ({ action, detail: {} })));
});
test("the outbox is read by its person alone, and moves only through the functions of the keeper", async () => {
  const me = seeded.get(eg)!, run = (actor: DbActor, sql: string) => withScope(db.app, eg, actor, (c) => c.query(sql));
  for (const actor of [{ kind: "human", userId: me.viewer }, system, { kind: "ai" }, { kind: "staff" } as never] as DbActor[]) assert.equal((await run(actor, "SELECT 1 FROM outbox")).rowCount, 0);
  for (const sql of ["UPDATE outbox SET state = 'sent'", "DELETE FROM outbox", "INSERT INTO outbox SELECT * FROM outbox", "SELECT app.outbox_take(1)", "SELECT app.outbox_fill('[]')", "SELECT app.outbox_countries()", "SELECT app.outbox_counts()"]) await assert.rejects(run(human(eg), sql), pgCode("42501", /permission denied/), sql);
  for (const pool of [db.keeper, db.admin, db.extractor]) await assert.rejects(pool.query("SELECT * FROM outbox"), pgCode("42501", /permission denied/));
  await assert.rejects(db.admin.query("SELECT app.outbox_take(1)"), pgCode("42501", /permission denied/)); await assert.rejects(db.keeper.query("SELECT * FROM reminder_settings"), pgCode("42501", /permission denied/));
  assert.deepEqual((await db.admin.query("SELECT * FROM app.outbox_counts()")).rows, [{ waiting: (await db.owner.query("SELECT count(*)::int AS n FROM outbox WHERE state = 'waiting'")).rows[0].n, staged: 0, sent: 0, failed: 0 }], "how many, and never whose");
  assert.equal((await db.keeper.query("SELECT * FROM app.outbox_take(10)")).rowCount, 0, "these people did not choose email");
  await assert.rejects(run(human(eg), "UPDATE reminder_settings SET days_ahead = NULL, email = true"), pgCode("23514"));
});
test("the database asks about the same payment by itself, at the same limits, and only the owner answers", async () => {
  const s: Scope = { tenantId: randomUUID(), regionId: "eu-central", countryCode: "GB" };
  await createWorkspace(db.owner, s); const me = await seed(s), as: DbActor = { kind: "human", userId: me.user };
  // The seeded entry: 1,000.00 USD in on 3 November from a page of no known kind, 50,050.00 GBP.
  const add = (c: Q, date: string, minor: bigint, notSame: string[] = [], who = me.user) => c.query(
    `WITH c AS (INSERT INTO confirmations (tenant_id, region_id, country_code, confirmed_by, entry_date, description, direction, amount_minor, currency) VALUES ($1,$2,$3,$4,$5,'x','in',$6,'USD') RETURNING confirmation_id) SELECT confirmation_id FROM c`, [...cols(s), who, date, minor])
    .then(({ rows }) => c.query("INSERT INTO ledger_entries (tenant_id, region_id, country_code, confirmation_id, fx_id, home_minor, home_currency, locked_by, not_same) VALUES ($1,$2,$3,$4,$5,$6,'GBP',$7,$8) RETURNING entry_id, not_same, page_kind", [...cols(s), rows[0].confirmation_id, me.fx, minor * 5005n / 100n, who, notSame]));
  const run = <T>(work: (c: Q) => Promise<T>, actor: DbActor = as) => withScope(db.app, s, actor, work as never) as Promise<T>;
  for (const day of ["2026-09-19", "2026-12-18"]) await assert.rejects(run((c) => add(c, day, 100_000n)), /SAME_PAYMENT/, day);
  await assert.rejects(run((c) => add(c, "2026-12-18", 100_000n, [randomUUID()])), /SAME_PAYMENT/);
  assert.equal((await run((c) => add(c, "2026-09-18", 100_000n))).rowCount, 1, "46 days");
  assert.equal((await run((c) => add(c, "2026-11-03", 100_001n, [me.entry]))).rows[0].not_same.length, 0, "only what was asked is kept");
  assert.deepEqual((await run((c) => add(c, "2026-12-18", 100_000n, [me.entry]))).rows.map((r) => [r.not_same, r.page_kind]), [[[me.entry], "hand"]]);
  // Two typed entries are one kind of page: 3 days.
  await assert.rejects(run((c) => add(c, "2026-09-15", 100_000n)), /SAME_PAYMENT/); assert.equal((await run((c) => add(c, "2026-09-14", 100_000n))).rowCount, 1);
  const say = (c: Q, by: string, line: number | null = null) => c.query("INSERT INTO payment_repeats (tenant_id, region_id, country_code, entry_id, extraction_id, line_index, said_by) VALUES ($1,$2,$3,$4,$5,$6,$7)", [...cols(s), me.entry, line === null ? null : me.extraction, line, by]);
  await assert.rejects(run((c) => say(c, me.viewer), { kind: "human", userId: me.viewer }), /HUMAN_REQUIRED/); await assert.rejects(run((c) => say(c, me.user), system), /HUMAN_REQUIRED/);
  await assert.rejects(run((c) => say(c, me.user, 0)), pgCode("23505"), "the line is in the ledger");
  await run((c) => say(c, me.user, 1)); await assert.rejects(run((c) => confirm(c, s, me.user, me.extraction, 1, 1n)), pgCode("23505"), "a closed line is not locked");
  await assert.rejects(run((c) => c.query("INSERT INTO entry_voids (tenant_id, region_id, country_code, entry_id, reason, voided_by) VALUES ($1,$2,$3,$4,'x',$5)", [...cols(s), me.entry, me.viewer]), { kind: "human", userId: me.viewer }), /HUMAN_REQUIRED/);
});
/** An admin on the team with one staged accountant for Egypt. */
async function staffAdds(email: string) {
  const staff = (await db.owner.query("SELECT app.staff_add($1, 'Ada Sample', 'admin', '$argon2id$x') AS id", [email])).rows[0].id;
  await db.owner.query("UPDATE staff SET must_change = false WHERE staff_id = $1", [staff]);
  const as = async (sql: string, v: unknown[]) => { const c = await db.admin.connect(); try { await c.query("BEGIN"); await c.query("SELECT set_config('app.staff_id', $1, true)", [staff]); const r = await c.query(sql, v); await c.query("COMMIT"); return r.rows[0]; } finally { c.release(); } };
  const { id } = await as("SELECT app.staff_accountant_add('Sample accountant', 'EG', 'SAMPLE-0001', 'Sample register', '{ar}', '2026-12-20') AS id", []);
  return { offer: (request: string) => as("SELECT app.staff_offer($1, $2)", [request, id]) };
}
