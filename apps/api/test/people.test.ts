import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase, withScope } from "@ledger/db";
import { seedAccount } from "../src/seed.ts";
import { buildServer } from "../src/server.ts";

const PASSWORD = "synthetic pass phrase";
let db: Awaited<ReturnType<typeof createTestDatabase>>, server: ReturnType<typeof buildServer>, storage: string;
const token: Record<string, string> = {};
async function call(method: "GET" | "POST", url: string, who: string | null, payload?: object) {
  const r = await server.inject({ method, url, ...(payload ? { payload } : {}), headers: who ? { authorization: `Bearer ${token[who]}` } : {} });
  return { status: r.statusCode, body: r.body && !url.endsWith(".csv") ? JSON.parse(r.body) : r.body } as { status: number; body: any };
}
const entry = (amount: string, rate?: object) => ({ date: "2026-11-02", description: "Retainer", direction: "in", amount, currency: "USD", ...(rate ? { rate } : {}) });
const rate = (r: string, reason?: string) => ({ rate: r, source: "Sample bank", asOf: "2026-11-02", ...(reason === undefined ? {} : { reason }) });
let owner: Awaited<ReturnType<typeof seedAccount>>, first: string, second: string;

before(async () => {
  db = await createTestDatabase("people"); storage = await mkdtemp(join(tmpdir(), "ledger-people-"));
  server = buildServer({ app: db.app, extractor: db.extractor, providers: [new MockProvider()], storageDir: storage, now: () => new Date("2026-12-23T12:00:00Z") });
  for (const [who, country] of [["owner", "EG"], ["stranger", "EG"]] as const) {
    const a = await seedAccount(db, country, `${who}@example.test`, PASSWORD);
    if (who === "owner") owner = a;
    token[who] = (await call("POST", "/v1/sessions", null, { email: a.email, password: PASSWORD })).body.token;
  }
  first = (await call("POST", "/v1/entries", "owner", entry("100.00", rate("50.1")))).body.entryId;
});
after(async () => { await server.close(); await db.close(); await rm(storage, { recursive: true, force: true }); });

test("a second rate for the same currency and day needs a reason, and keeps it", async () => {
  const bare = await call("POST", "/v1/entries", "owner", entry("200.00", rate("49.8")));
  assert.deepEqual([bare.status, bare.body.error.code], [422, "RATE_REASON"]);
  assert.equal((await call("POST", "/v1/preview", "owner", entry("200.00", rate("49.8")))).body.error.code, "RATE_REASON");
  assert.equal((await call("POST", "/v1/entries", "owner", entry("200.00", rate("49.8", "   ")))).body.error.code, "RATE_REASON");
  assert.equal((await call("POST", "/v1/entries", "owner", entry("150.00", rate("50.100")))).status, 201, "the same rate written with another zero is the same rate");
  const told = await call("POST", "/v1/entries", "owner", entry("200.00", rate("49.8", "Paid out by another bank")));
  assert.equal(told.status, 201); second = told.body.entryId;
  assert.equal((await call("GET", `/v1/entries/${second}`, "owner")).body.fx.reason, "Paid out by another bank");
  assert.equal((await call("POST", "/v1/entries", "owner", { ...entry("1.00", { ...rate("48"), asOf: "2026-11-03" }) })).status, 201, "another day is another rate");
  assert.match((await call("GET", "/v1/entries.csv", "owner")).body, /Paid out by another bank/);
});
test("two different rates arriving together cannot both pass without a reason", async () => {
  const day = { source: "Sample bank", asOf: "2026-11-09" };
  const both = await Promise.all(["47.1", "47.2", "47.3"].map((r, i) => call("POST", "/v1/entries", "owner", { ...entry(`${10 + i}.00`), rate: { rate: r, ...day } })));
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 422, 422]);
});
test("an invitation lets one person in, once", async () => {
  assert.equal((await call("POST", "/v1/invitations", null)).status, 401);
  const { status, body: { code, expiresAt } } = await call("POST", "/v1/invitations", "owner");
  assert.equal(status, 201); assert.ok(Date.parse(expiresAt) > Date.now() + 6 * 86_400_000);
  const accept = (n: number, c = code) => call("POST", "/v1/invitations/accept", null, { code: c, email: `books${n}@example.test`, password: PASSWORD, name: "Sample Accountant", device: "phone" });
  assert.equal((await accept(0, "AAAAA-AAAAA-AAAAA-AAAAA")).body.error.code, "WRONG_INVITATION");
  const both = await Promise.all([accept(1), accept(2, code.toLowerCase())]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 422]);
  const came = both.find((r) => r.status === 201)!.body;
  assert.match(came.recoveryCode, /^[0-9A-Z-]{23}$/); token.books = came.token;
  assert.deepEqual([(await call("GET", "/v1/me", "books")).body.role, (await call("GET", "/v1/me", "books")).body.country], ["viewer", "EG"]);
  assert.equal((await accept(3)).body.error.code, "WRONG_INVITATION");
  assert.equal((await db.owner.query("SELECT count(*)::int AS n FROM users WHERE email LIKE 'books%'")).rows[0].n, 1, "a refused person leaves nothing behind");
});
test("an old invitation does not work", async () => {
  const { code } = (await call("POST", "/v1/invitations", "owner")).body;
  await db.owner.query("UPDATE invitations SET expires_at = now() - interval '1 minute'");
  assert.equal((await call("POST", "/v1/invitations/accept", null, { code, email: "late@example.test", password: PASSWORD, name: "Late" })).body.error.code, "WRONG_INVITATION");
});
test("the accountant reads the ledger and can change nothing in it", async () => {
  assert.equal((await call("GET", "/v1/entries", "books")).body.entries.length, 5);
  for (const [url, payload] of [["/v1/entries", entry("5.00", rate("50.1"))], [`/v1/entries/${first}/correct`, { amount: "1.00" }], [`/v1/entries/${first}/void`, { reason: "x" }], ["/v1/invitations", undefined], [`/v1/people/${owner.userId}/remove`, undefined]] as const) {
    const r = await call("POST", url, "books", payload);
    assert.deepEqual([r.status, r.body.error.code], [403, "READ_ONLY"], url);
  }
});
test("an entry is checked by someone who did not lock it, and the newest check counts", async () => {
  const check = (who: string, id: string, state: string, note?: string) => call("POST", `/v1/entries/${id}/checks`, who, { state, ...(note === undefined ? {} : { note }) });
  assert.deepEqual([(await check("owner", first, "checked")).status, (await check("owner", first, "checked")).body.error.code], [403, "SECOND_PERSON"]);
  assert.equal((await check("stranger", first, "checked")).status, 403);
  assert.equal((await check("books", first, "question", " ")).body.error.code, "NOTE_NEEDED");
  assert.equal((await check("books", first, "question", "Which invoice is this?")).status, 201);
  assert.equal((await call("GET", "/v1/overview", "owner")).body.questions, 1);
  const seen = (await call("GET", `/v1/entries/${first}`, "owner")).body.check;
  assert.deepEqual([seen.state, seen.note, seen.by], ["question", "Which invoice is this?", "Sample Accountant"]);
  assert.equal((await check("books", first, "checked")).status, 201);
  assert.deepEqual([(await call("GET", `/v1/entries/${first}`, "owner")).body.check.state, (await call("GET", "/v1/overview", "owner")).body.questions], ["checked", 0]);
  assert.equal((await call("GET", `/v1/entries/${second}`, "owner")).body.check, null);
});
test("the database refuses a check by the person who locked the entry, or in someone else's name", async () => {
  const insert = (actor: string, by: string) => withScope(db.app, owner.scope, { kind: "human", userId: actor }, (c) => c.query(
    "INSERT INTO entry_checks (tenant_id, region_id, country_code, entry_id, state, checked_by) VALUES ($1,$2,$3,$4,'checked',$5)", [owner.scope.tenantId, owner.scope.regionId, "EG", first, by]));
  await assert.rejects(insert(owner.userId, owner.userId), /SECOND_PERSON/);
  const books = (await db.owner.query("SELECT user_id FROM users WHERE role = 'viewer'")).rows[0].user_id;
  await assert.rejects(insert(owner.userId, books), /HUMAN_REQUIRED/);
});
test("the owner ends the accountant's access, and their checks stay without a name", async () => {
  const { people } = (await call("GET", "/v1/people", "owner")).body, books = people.find((p: any) => p.role === "viewer");
  assert.deepEqual([people.length, books.name], [2, "Sample Accountant"]);
  assert.equal((await call("POST", `/v1/people/${owner.userId}/remove`, "owner")).status, 404, "the owner is not removed this way");
  assert.equal((await call("POST", `/v1/people/${books.userId}/remove`, "stranger")).status, 404);
  assert.equal((await call("POST", `/v1/people/${books.userId}/remove`, "owner")).status, 204);
  assert.equal((await call("GET", "/v1/entries", "books")).status, 401);
  const { check } = (await call("GET", `/v1/entries/${first}`, "owner")).body;
  assert.deepEqual([check.state, check.by], ["checked", null]);
});
test("when the owner closes the account, everyone they let in leaves and open invitations end", async () => {
  const code = async () => (await call("POST", "/v1/invitations", "owner")).body.code as string;
  const join = (c: string, email: string) => call("POST", "/v1/invitations/accept", null, { code: c, email, password: PASSWORD, name: "Synthetic Reader" });
  const used = await join(await code(), "reader@example.test"), open = await code();
  token.reader = used.body.token; assert.equal((await call("GET", "/v1/entries", "reader")).status, 200);
  assert.equal((await call("POST", "/v1/me/close", "owner", { password: PASSWORD })).status, 204);
  assert.equal((await call("GET", "/v1/entries", "reader")).status, 401);
  assert.equal((await join(open, "late-reader@example.test")).body.error.code, "WRONG_INVITATION");
  assert.ok((await db.owner.query("SELECT 1 FROM ledger_entries WHERE tenant_id = $1", [owner.scope.tenantId])).rowCount, "the ledger stays");
});
