import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import { hashPassword } from "../src/password.ts";
import { seedAccount } from "../src/seed.ts";
import { buildServer } from "../src/server.ts";

const PASSWORD = "synthetic pass phrase", FIRST = "AAAAA-BBBBB-CCCCC-DDDDD", QUESTION = "Does the simplified system fit work for clients abroad?";
let db: Awaited<ReturnType<typeof createTestDatabase>>, server: ReturnType<typeof buildServer>;
const token: Record<string, string> = {}, cookie: Record<string, string> = {}, listed: Record<string, string> = {};
interface Answer { status: number; body: any; code?: string }
async function call(method: "GET" | "POST", url: string, who: string, payload?: object): Promise<Answer> {
  const r = await server.inject({ method, url: `/v1${url}`, ...(payload ? { payload } : {}), headers: { authorization: `Bearer ${token[who]}` } }), body = r.body ? JSON.parse(r.body) : null;
  return { status: r.statusCode, body, code: body?.error?.code };
}
async function admin(method: "GET" | "POST", url: string, who: string, payload?: object): Promise<Answer> {
  const r = await server.inject({ method, url: `/admin/v1${url}`, ...(payload ? { payload } : {}), headers: { "x-ledger-client": "web", ...(cookie[who] ? { cookie: cookie[who] } : {}) } }), body = r.body ? JSON.parse(r.body) : null;
  if (r.headers["set-cookie"]) cookie[who] = String(r.headers["set-cookie"]).split(";")[0]!;
  return { status: r.statusCode, body, code: body?.error?.code };
}
const income = (who: string, amount: string, currency: string) => call("POST", "/entries", who, { date: "2026-11-02", description: "Retainer", direction: "in", amount, currency, key: randomUUID() });
const accountant = (country: string, licence: string, name = "Synthetic Checker") => ({ name, country, licence, issuer: "Synthetic register", languages: ["en", "ar"], checkedOn: "2026-12-20" });
const ids = (r: Answer) => r.body.suggestions.map((s: any) => s.id);

before(async () => {
  db = await createTestDatabase("help");
  server = buildServer({ app: db.app, extractor: db.extractor, admin: db.admin, providers: [new MockProvider()], storageDir: "/nowhere", now: () => new Date("2026-12-23T12:00:00Z") });
  for (const [who, country] of [["owner", "EG"], ["other", "EG"], ["uk", "GB"], ["japan", "JP"]] as const) {
    await seedAccount(db, country, `${who}@example.test`, PASSWORD);
    token[who] = (await server.inject({ method: "POST", url: "/v1/sessions", payload: { email: `${who}@example.test`, password: PASSWORD } })).json().token;
  }
  for (const [who, role] of [["ada", "admin"], ["sam", "support"]] as const) {
    await db.owner.query("SELECT app.staff_add($1,$2,$3,$4)", [`${who}@staff.test`, who, role, await hashPassword(FIRST)]);
    await admin("POST", "/sessions", who, { email: `${who}@staff.test`, password: FIRST }); await admin("POST", "/me/password", who, { current: FIRST, password: PASSWORD });
  }
});
after(async () => { await server.close(); await db.close(); });

test("the suggestions follow the income of the year, each with its question and its source", async () => {
  const none = await call("GET", "/suggestions", "owner");
  assert.deepEqual(ids(none), ["simplified", "register", "books"]);
  assert.match(none.body.suggestions[0].ask.en, /90 percent/); assert.match(none.body.suggestions[0].source.url, /^https:/); assert.ok(none.body.disclaimer);
  await income("owner", "499999.99", "EGP"); assert.ok(!ids(await call("GET", "/suggestions", "owner")).includes("vat"));
  await income("owner", "0.01", "EGP"); assert.deepEqual(ids(await call("GET", "/suggestions", "owner")), ["simplified", "vat", "register", "books"]);
  await income("owner", "19500000", "EGP"); assert.ok(ids(await call("GET", "/suggestions", "owner")).includes("simplified"), "up to the limit is inside it");
  await income("owner", "0.02", "EGP"); assert.deepEqual(ids(await call("GET", "/suggestions", "owner")), ["vat", "register", "books"]);
  await income("uk", "1000", "GBP"); assert.deepEqual(ids(await call("GET", "/suggestions", "uk")), ["trading-allowance"]);
  await income("uk", "0.01", "GBP"); assert.deepEqual(ids(await call("GET", "/suggestions", "uk")), ["register"]);
  assert.deepEqual(ids(await call("GET", "/suggestions", "japan")), [], "nothing for a country nobody has read");
});
test("a suggestion that was put away stays away for that tax year and no other", async () => {
  assert.equal((await call("POST", "/suggestions/vat/away", "owner")).status, 204); assert.equal((await call("POST", "/suggestions/vat/away", "owner")).status, 204);
  assert.equal((await call("POST", "/suggestions/nothing/away", "owner")).status, 404);
  const away = async (year: number) => (await call("GET", `/suggestions?taxYear=${year}`, "owner")).body.suggestions.filter((s: any) => s.away).map((s: any) => s.id);
  assert.deepEqual([await away(2026), await away(2027)], [["vat"], []]);
  assert.equal((await call("GET", "/suggestions", "other")).body.suggestions.some((s: any) => s.away), false);
});

test("a question goes to the team with its words and nothing about money or the person", async () => {
  assert.deepEqual((await call("GET", "/help", "owner")).body, { listed: false, request: null });
  assert.equal((await call("POST", "/help", "owner", { question: "  ", language: "en" })).code, "NOTE_NEEDED");
  assert.equal((await call("POST", "/help", "owner", { question: "x".repeat(1001), language: "en" })).status, 400);
  const made = await call("POST", "/help", "owner", { question: QUESTION, language: "en" });
  assert.deepEqual([made.status, made.body.listed, made.body.request.state, made.body.request.taxYear, made.body.request.accountant], [201, false, "open", 2026, null]);
  assert.equal((await call("POST", "/help", "owner", { question: "Another", language: "en" })).code, "ONE_REQUEST");
  await call("POST", "/help", "uk", { question: "VAT", language: "en" });
  const seen = (await admin("GET", "/requests", "sam")).body.requests;
  assert.deepEqual(seen.map((r: any) => [r.country, r.question]), [["EG", QUESTION], ["GB", "VAT"]]);
  assert.deepEqual(Object.keys(seen[0]).sort(), ["accountant", "askedAt", "country", "id", "language", "question", "sample", "state", "taxYear", "turnedDown"]);
  assert.deepEqual((await admin("GET", "/requests?country=GB", "sam")).body.requests.length, 1);
});
test("only an admin adds an accountant, offers one or records a signature", async () => {
  for (const [who, a] of [["real", accountant("EG", "EG-100")], ["second", accountant("EG", "EG-200", "Synthetic Second")], ["uk", accountant("GB", "UK-1")], ["sample", accountant("GB", "sample-0002", "Sample accountant")]] as const) {
    assert.equal((await admin("POST", "/accountants", "sam", a)).code, "ADMIN_ONLY");
    listed[who] = (await admin("POST", "/accountants", "ada", a)).body.accountantId;
  }
  assert.equal((await admin("POST", "/accountants", "ada", accountant("EG", "eg-100"))).code, "ALREADY_LISTED");
  assert.equal((await admin("POST", "/accountants", "ada", { ...accountant("EG", "EG-3"), checkedOn: "2099-01-01" })).code, "FUTURE_DATE");
  assert.equal((await admin("POST", "/accountants", "ada", { ...accountant("EG", "EG-3"), checkedOn: "2026-02-30" })).code, "BAD_DATE");
  const { id } = (await admin("GET", "/requests?country=EG", "sam")).body.requests[0];
  assert.equal((await admin("POST", `/requests/${id}/offer`, "sam", { accountantId: listed.real })).code, "ADMIN_ONLY");
  assert.equal((await admin("POST", `/accountants/${listed.real}/signatures`, "sam", { country: "EG", taxYear: 2026, version: "2026.1", signedOn: "2026-12-21" })).code, "ADMIN_ONLY");
  assert.equal((await admin("POST", `/accountants/${listed.real}/disable`, "sam")).code, "ADMIN_ONLY");
  assert.equal((await admin("POST", `/requests/${id}/offer`, "ada", { accountantId: listed.uk })).code, "WRONG_ACCOUNTANT", "an accountant of another country");
  assert.equal((await admin("GET", "/accountants", "sam")).body.accountants.find((a: any) => a.id === listed.sample).sample, true);
});
test("the owner says no to one accountant and lets the next one in with a code", async () => {
  const { id } = (await call("GET", "/help", "owner")).body.request;
  assert.equal((await admin("POST", `/requests/${id}/offer`, "ada", { accountantId: listed.real })).status, 204);
  assert.equal((await admin("POST", `/requests/${id}/offer`, "ada", { accountantId: listed.second })).status, 404, "it is offered already");
  const offered = (await call("GET", "/help", "owner")).body;
  assert.deepEqual([offered.listed, offered.request.state, offered.request.accountant], [true, "offered", { id: listed.real, name: "Synthetic Checker", country: "EG", licence: "EG-100", issuer: "Synthetic register", languages: ["en", "ar"], checkedBy: "ada", checkedOn: "2026-12-20", sample: false }]);
  for (const [who, code] of [["other", 409], ["uk", 409]] as const) assert.equal((await call("POST", `/help/${id}/accept`, who, { accountantId: listed.real })).status, code, who);
  assert.equal((await call("POST", `/help/${id}/accept`, "owner", { accountantId: listed.second })).code, "HELP_STEP", "only the one who was shown");
  assert.equal((await call("POST", `/help/${id}/decline`, "owner", { accountantId: listed.real })).status, 204);
  assert.equal((await call("GET", "/help", "owner")).body.request.state, "open");
  assert.equal((await admin("POST", `/requests/${id}/offer`, "ada", { accountantId: listed.real })).code, "WRONG_ACCOUNTANT", "nobody is offered twice");
  await admin("POST", `/requests/${id}/offer`, "ada", { accountantId: listed.second });
  const yes = await call("POST", `/help/${id}/accept`, "owner", { accountantId: listed.second });
  assert.equal(yes.status, 201); assert.match(yes.body.code, /^[0-9A-Z-]{23}$/);
  assert.equal((await call("POST", `/help/${id}/accept`, "owner", { accountantId: listed.second })).code, "HELP_STEP");
  const joined = await server.inject({ method: "POST", url: "/v1/invitations/accept", payload: { code: yes.body.code, email: "books@example.test", password: PASSWORD, name: "Synthetic Second", device: "phone" } });
  assert.equal(joined.statusCode, 201); token.books = joined.json().token;
  assert.equal((await call("GET", "/help", "books")).body.request.question, QUESTION);
  for (const url of [`/help/${id}/close`, "/suggestions/books/away"]) assert.equal((await call("POST", url, "books")).code, "READ_ONLY");
  assert.equal((await call("POST", "/help", "books", { question: "x", language: "en" })).code, "READ_ONLY");
  const { events } = (await call("GET", "/audit", "owner")).body, help = events.filter((e: any) => e.action.startsWith("help."));
  assert.deepEqual(help.map((e: any) => [e.action, e.actorKind]), [["help.accepted", "human"], ["help.offered", "staff"], ["help.declined", "human"], ["help.offered", "staff"], ["help.asked", "human"]]);
  assert.ok(!JSON.stringify(events).includes("simplified system")); assert.equal((await call("GET", "/audit/check", "owner")).body.intact, true);
});
test("an accountant the team no longer stands behind is taken back before anyone lets them in", async () => {
  const { id } = (await call("GET", "/help", "uk")).body.request;
  await admin("POST", `/requests/${id}/offer`, "ada", { accountantId: listed.uk });
  assert.equal((await admin("POST", `/accountants/${listed.uk}/disable`, "ada")).status, 204); assert.equal((await admin("POST", `/accountants/${listed.uk}/disable`, "ada")).status, 404);
  assert.equal((await call("POST", `/help/${id}/accept`, "uk", { accountantId: listed.uk })).code, "HELP_STEP");
  assert.equal((await admin("POST", `/requests/${id}/offer`, "ada", { accountantId: listed.uk })).code, "WRONG_ACCOUNTANT");
  assert.deepEqual([(await call("GET", "/help", "uk")).body.request.state, (await call("GET", "/audit", "uk")).body.events[0].action], ["open", "help.withdrawn"]);
});
test("a signature shows for exactly the file that was signed, and a new version has none", async () => {
  const signed = async (who: string) => (await call("GET", "/rules", who)).body.signed;
  const sign = (id: string, country: string, version = "2026.1", signedOn = "2026-12-21") => admin("POST", `/accountants/${id}/signatures`, "ada", { country, taxYear: 2026, version, signedOn });
  assert.equal(await signed("owner"), null);
  assert.equal((await sign(listed.real!, "GB")).code, "WRONG_ACCOUNTANT"); assert.equal((await sign(listed.real!, "EG", "2026.9")).code, "UNKNOWN_RULES"); assert.equal((await sign(listed.uk!, "GB")).code, "WRONG_ACCOUNTANT", "a disabled one signs nothing");
  assert.equal((await sign(listed.real!, "EG")).status, 204); assert.equal((await sign(listed.real!, "EG")).code, "ALREADY_SIGNED");
  assert.deepEqual(await signed("owner"), { name: "Synthetic Checker", licence: "EG-100", on: "2026-12-21", sample: false });
  assert.deepEqual([await signed("uk"), await signed("japan")], [null, null]);
  await sign(listed.sample!, "GB"); assert.equal((await signed("uk")).sample, true, "a sample never shows without its mark");
  const eg = (await admin("GET", "/countries", "sam")).body.countries.find((c: any) => c.code === "EG");
  assert.deepEqual([eg.level, eg.version, eg.signed.name, eg.workspaces, eg.waiting], ["estimate", "2026.1", "Synthetic Checker", 2, 0]);
  // The same signature under another version or another file is about something else.
  const change = async (sql: string) => { const c = await db.owner.connect(); try { await c.query("BEGIN; SET LOCAL session_replication_role = replica"); await c.query(`UPDATE rule_signatures SET ${sql} WHERE country_code = 'EG'`); await c.query("COMMIT"); } finally { c.release(); } };
  await change("version = '2026.2'"); assert.equal(await signed("owner"), null);
  await change("version = '2026.1'"); assert.ok(await signed("owner"));
  await change("file_sha256 = sha256('another file')"); assert.equal(await signed("owner"), null);
  assert.equal((await admin("GET", "/countries", "sam")).body.countries.find((c: any) => c.code === "EG").signed, null);
});
test("five questions in a day are the limit, and a closed one keeps its words from the team", async () => {
  await call("POST", `/help/${(await call("GET", "/help", "owner")).body.request.id}/close`, "owner");
  for (let i = 0; i < 4; i++) { const r = await call("POST", "/help", "owner", { question: `Question ${i}`, language: "ar" }); assert.equal(r.status, 201); await call("POST", `/help/${r.body.request.id}/close`, "owner"); }
  assert.deepEqual([(await call("POST", "/help", "owner", { question: "One more", language: "en" })).status, (await call("POST", "/help", "owner", { question: "One more", language: "en" })).code], [429, "TOO_MANY_REQUESTS"]);
  const closed = (await admin("GET", "/requests?state=closed", "sam")).body.requests;
  assert.deepEqual([closed.length, closed.every((r: any) => r.question === null)], [5, true]);
});
test("when the owner leaves, what they asked goes with their name", async () => {
  await call("POST", "/help", "other", { question: "My synthetic secret", language: "en" });
  assert.equal((await call("POST", "/me/close", "other", { password: PASSWORD })).status, 204);
  assert.equal((await db.owner.query("SELECT 1 FROM help_requests WHERE question LIKE '%secret%'")).rowCount, 0);
  assert.equal((await admin("GET", "/requests?country=EG", "sam")).body.requests.length, 0);
});
test("people are listed for one country, and every look and change of the team is in the log", async () => {
  assert.deepEqual((await admin("GET", "/people?country=GB", "sam")).body.people.map((p: any) => p.country), ["GB"]);
  const { events, check } = (await admin("GET", "/log", "ada")).body, done = new Set(events.map((e: any) => e.action));
  assert.equal(check.brokenAt, null);
  for (const a of ["accountant.added", "accountant.offered", "accountant.disabled", "rules.signed", "requests.listed", "countries.read", "accountants.listed"]) assert.ok(done.has(a), a);
  assert.doesNotMatch(JSON.stringify(events), /simplified system|VAT/);
  for (const path of ["/countries", "/requests", "/accountants"]) assert.equal((await server.inject({ url: `/admin/v1${path}`, headers: { authorization: `Bearer ${token.uk}` } })).statusCode, 401);
});

/** The panel asks through views, so the plan can be asked of the same text. The rows are as wide as real ones. Ten thousand people and requests in forty countries. */
test("the panel counts and lists with an index, however many people there are", async () => {
  const c = await db.owner.connect();
  try {
    await c.query("BEGIN; SET LOCAL session_replication_role = replica");
    const many = "FROM generate_series(1, 10000) i JOIN (SELECT country_code, region_id, row_number() OVER (ORDER BY country_code) - 1 AS n FROM countries LIMIT 40) k ON k.n = i % 40";
    await c.query(`INSERT INTO users (tenant_id, region_id, country_code, user_id, email, display_name, password_hash, recovery_sha256, role, joined_at) SELECT md5('t' || i)::uuid, region_id, country_code, md5('u' || i)::uuid, i || '@example.test', 'Synthetic', '$argon2id$' || repeat('x', 87), sha256('x'), 'owner', now() - i * interval '1 minute' ${many}`);
    await c.query(`INSERT INTO help_requests (tenant_id, region_id, country_code, language, tax_year, question, state, asked_by, asked_at) SELECT md5('t' || i)::uuid, region_id, country_code, 'en', 2026, 'Synthetic', CASE WHEN i % 10 = 0 THEN 'open' ELSE 'closed' END, md5('u' || i)::uuid, now() - i * interval '1 minute' ${many}`);
    await c.query("COMMIT"); await c.query("VACUUM ANALYZE users"); await c.query("VACUUM ANALYZE help_requests");
    interface Plan { "Node Type": string; "Relation Name"?: string; "Actual Rows": number; "Actual Loops": number; Plans?: Plan[] }
    const nodes = (p: Plan): Plan[] => [p, ...(p.Plans ?? []).flatMap(nodes)];
    for (const [sql, most] of [
      ["SELECT * FROM app.country_counts", 11_100],
      ["SELECT * FROM app.request_rows r WHERE r.state = 'open' AND r.country_code = 'AD' ORDER BY r.asked_at, r.request_id LIMIT 51", 60],
      ["SELECT * FROM app.request_rows r WHERE r.state = 'open' ORDER BY r.asked_at, r.request_id LIMIT 51", 60],
      ["SELECT user_id FROM users WHERE anonymized_at IS NULL AND country_code = 'AD' ORDER BY joined_at DESC, user_id DESC LIMIT 51", 60],
    ] as const) {
      const plan = nodes((await c.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`)).rows[0]["QUERY PLAN"][0].Plan).filter((p) => ["users", "help_requests"].includes(p["Relation Name"]!));
      assert.ok(plan.length && plan.every((p) => /Index/.test(p["Node Type"])), `${sql}: ${plan.map((p) => `${p["Node Type"]} ${p["Relation Name"]}`)}`);
      assert.ok(plan.reduce((n, p) => n + p["Actual Rows"] * p["Actual Loops"], 0) <= most, sql);
    }
  } finally { c.release(); }
});
