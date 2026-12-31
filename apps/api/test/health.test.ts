import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { PRINTED, connectDatabase, createTestDatabase, printedSecret } from "@ledger/db";
import { type Level, createLog, scrub } from "../src/log.ts";
import { hashPassword } from "../src/password.ts";
import { seedAccount } from "../src/seed.ts";
import { refuseSample } from "../src/seed-demo.ts";
import { buildServer } from "../src/server.ts";

const PASSWORD = "synthetic pass phrase", EMAIL = "log@example.test";
let db: Awaited<ReturnType<typeof createTestDatabase>>, server: ReturnType<typeof buildServer>, storage: string;
const lines: string[] = [], parsed = () => lines.map((l) => JSON.parse(l) as Record<string, unknown> & { level: Level });
const build = (over: object = {}) => buildServer({ app: db.app, extractor: db.extractor, providers: [new MockProvider()], storageDir: storage, log: createLog((l) => lines.push(l)), ...over });
before(async () => { db = await createTestDatabase("health"); storage = await mkdtemp(join(tmpdir(), "ledger-health-")); server = build(); await seedAccount(db, "GB", EMAIL, PASSWORD); });
after(async () => { await server.close(); await db.close(); await rm(storage, { recursive: true, force: true }); });

test("healthy and ready are two questions, and the answer names the part that fails", async () => {
  assert.deepEqual((await server.inject("/healthz")).json(), { ok: true });
  assert.deepEqual((await server.inject("/readyz")).json(), { ok: true, parts: { database: true, reader: true, storage: true } });
  const file = join(storage, "a-file"); await writeFile(file, "");
  const broken = build({ storageDir: join(file, "below") });
  const r = await broken.inject("/readyz");
  assert.equal(r.statusCode, 503);
  assert.deepEqual(r.json().parts, { database: true, reader: true, storage: false });
  assert.equal((await broken.inject("/healthz")).statusCode, 200);
  await broken.close();
});
test("every request leaves one line with its route and a trace id that the caller gets too", async () => {
  lines.length = 0;
  const id = "0af7651916cd43dd8448eb211c80319c";
  const r = await server.inject({ method: "POST", url: "/v1/sessions?note=private-words", headers: { traceparent: `00-${id}-b7ad6b7169203331-01` }, payload: { email: EMAIL, password: "not the right one" } });
  assert.equal(r.headers["x-trace-id"], id);
  const [line] = parsed();
  assert.equal(lines.length, 1);
  assert.deepEqual([line!.event, line!.level, line!.route, line!.status, line!.trace_id], ["request", "info", "/v1/sessions", 401, id]);
  assert.ok(!/private-words|log@|not the right/.test(lines.join("")));
  const own = await server.inject({ url: "/v1/me", headers: { traceparent: "00-<script>-1-1" } });
  assert.match(String(own.headers["x-trace-id"]), /^[0-9a-f]{32}$/);
  lines.length = 0;
  await server.inject("/healthz");
  assert.equal(lines.length, 0, "a probe that passes is not worth a line");
});
test("tries to sign in can be told apart in the log, and nobody is named", async () => {
  const from = async (remoteAddress: string, email: string, password: string) => {
    lines.length = 0;
    await server.inject({ method: "POST", url: "/v1/sessions", remoteAddress, payload: { email, password } });
    const line = parsed().find((l) => l.event === "request")!, text = lines.join("");
    for (const secret of [remoteAddress, email, email.split("@")[0]!, password]) assert.ok(!text.includes(secret), secret);
    return line;
  };
  const wrong = await from("203.0.113.7", EMAIL, "not the right one"), stranger = await from("203.0.113.7", "nobody@example.test", "not the right one"), right = await from("203.0.113.8", EMAIL.toUpperCase(), PASSWORD);
  assert.deepEqual([wrong.code, stranger.code, right.code], ["WRONG_SIGN_IN", "WRONG_SIGN_IN", undefined]);
  for (const l of [wrong, stranger, right]) for (const mark of [l.from, l.account]) assert.match(String(mark), /^[a-p]{12}$/);
  assert.equal(wrong.from, stranger.from);
  assert.notEqual(wrong.from, right.from);
  assert.equal(wrong.account, right.account);
  assert.notEqual(wrong.account, stranger.account);
  assert.match(String(right.user), /^[0-9a-f-]{36}$/);
  assert.deepEqual([wrong.user, stranger.user], [right.user, undefined]);
  lines.length = 0;
  await server.inject({ url: "/v1/me", remoteAddress: "203.0.113.7" });
  assert.deepEqual([parsed()[0]!.code, parsed()[0]!.from], ["SIGN_IN", wrong.from]);
});
test("a whole visit, from sign-in to a locked line, writes nothing private to the log", async () => {
  lines.length = 0;
  const token = (await server.inject({ method: "POST", url: "/v1/sessions", payload: { email: EMAIL, password: PASSWORD } })).json().token as string;
  const auth = { authorization: `Bearer ${token}` };
  const bytes = await readFile(new URL("../../../evals/fixtures/d08-statement-gbp.pdf", import.meta.url));
  const id = (await server.inject({ method: "POST", url: "/v1/documents", payload: bytes, headers: { ...auth, "content-type": "application/octet-stream", "x-file-name": "Jane Doe statement.pdf" } })).json().documentId as string;
  await server.inject({ method: "POST", url: `/v1/documents/${id}/extract`, headers: auth });
  const { extractionId, lines: read } = (await server.inject({ url: `/v1/documents/${id}`, headers: auth })).json().reading;
  const l = read[0];
  await server.inject({ method: "POST", url: `/v1/extractions/${extractionId}/lines/0/lock`, headers: auth, payload: { date: l.date, description: l.description, direction: l.direction, amount: l.amount, currency: l.currency } });
  await server.inject({ url: "/v1/export.csv", headers: auth });
  const text = lines.join("");
  for (const secret of [token, EMAIL, PASSWORD, "Jane", l.description, l.amount]) assert.ok(!text.includes(secret), secret);
  const page = parsed().find((x) => x.event === "page.read")!;
  assert.deepEqual([page.document, page.mode], [id, "mock"]);
  assert.match(String(page.trace_id), /^[0-9a-f]{32}$/);
});
test("an unexpected error is logged with its trace, and the caller learns nothing from it", async () => {
  lines.length = 0;
  const closed = build({ app: { connect: async () => { throw new Error("no route to host for jane@example.test"); }, query: async () => { throw new Error("no route to host for jane@example.test"); } } });
  const r = await closed.inject({ method: "POST", url: "/v1/sessions", payload: { email: EMAIL, password: PASSWORD } });
  assert.equal(r.statusCode, 500);
  assert.ok(!r.body.includes("route to host"));
  const failed = parsed().find((x) => x.event === "failed")!;
  assert.deepEqual([failed.level, failed.message, failed.trace_id], ["error", "no route to host for [email]", r.headers["x-trace-id"]]);
  await closed.close();
});
test("what looks private is taken out of a line, and ids stay", () => {
  const id = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
  assert.equal(scrub(`page ${id} failed`), `page ${id} failed`);
  for (const [text, clean] of [
    ["to amira@example.test now", "to [email] now"], ["Bearer abc.def", "[key]"], [`key ${["sk", "ant", "1234567890"].join("-")}`, "key [key]"], ["ABCDE-FGHJK-MNPQR-STVWX", "[code]"],
    ["GB29 NWBK 6016 1331 9268 19", "[account]"], ["call +20 100 123 4567", "call [number]"], [`GB.${id}.${"a".repeat(43)}`, "[token]"], ["took 1250 ms", "took 1250 ms"], ["2026-12-23", "2026-12-23"],
  ] as const) assert.equal(scrub(text), clean, text);
});
/** Runs main.ts as its own process until it says that it started, or until it ends. */
async function start(env: Record<string, string>) {
  const { LEDGER_OWNER_URL, ...rest } = process.env, at = new URL(LEDGER_OWNER_URL ?? "postgres://127.0.0.1:54329");
  const child = spawn(process.execPath, [new URL("../src/main.ts", import.meta.url).pathname], { env: { ...rest, LEDGER_DATABASE_URL: `postgres://${at.host}`, LEDGER_DATABASE: db.name, LEDGER_STORAGE: storage, PORT: "0", LEDGER_RATES: "off", ...env } });
  let said = ""; const ended = new Promise<number | null>((yes) => child.once("close", yes));
  const url = new Promise<string | undefined>((yes) => { for (const s of [child.stdout, child.stderr]) s.on("data", (b) => { said += b; const m = /"event":"started".*?"url":"([^"]+)"/.exec(said); if (m) yes(m[1]); }); void ended.then(() => yes(undefined)); });
  return { url: await url, said: () => said, stop: () => { child.kill("SIGTERM"); return ended; } };
}
test("the server works without the login of the owner, and does not start with it", async () => {
  const good = await start({}); const ready = good.url && await (await fetch(`${good.url}/readyz`)).json(); await good.stop();
  assert.deepEqual(ready, { ok: true, parts: { database: true, reader: true, storage: true } }, good.said());
  const four = await connectDatabase(db.name); await four.close();
  assert.ok(!("owner" in four));
  const held = await start({ LEDGER_OWNER_URL: process.env.LEDGER_OWNER_URL ?? "postgres://ledger_owner@127.0.0.1:54329/postgres" }); await held.stop();
  assert.equal(held.url, undefined); assert.match(held.said(), /LEDGER_OWNER_URL/);
});
test("the server does not start on tables that are behind", async () => {
  const last = (await db.owner.query("DELETE FROM schema_migrations WHERE name = (SELECT max(name) FROM schema_migrations) RETURNING name")).rows[0].name;
  try { const s = await start({}); await s.stop(); assert.equal(s.url, undefined); assert.match(s.said(), /npm run db:prepare/); }
  finally { await db.owner.query("INSERT INTO schema_migrations (name) VALUES ($1)", [last]); }
});
test("every answer carries the safety headers, also one that is not there", async () => {
  for (const url of ["/v1/me", "/v1/entries.csv", "/healthz", "/nothing-here"]) {
    const { headers } = await server.inject(url);
    assert.deepEqual([headers["x-content-type-options"], headers["referrer-policy"], headers["content-security-policy"], headers["strict-transport-security"]],
      ["nosniff", "no-referrer", "default-src 'none'; frame-ancestors 'none'", undefined], url);
  }
  const secure = build({ secureCookies: true });
  assert.equal((await secure.inject("/v1/me")).headers["strict-transport-security"], "max-age=31536000"); await secure.close();
});
test("a server that strangers can reach does not start on a secret that is printed in the repository", async () => {
  for (const env of [{ LEDGER_HTTPS: "1" }, { LEDGER_PROXY: "loopback" }] as Record<string, string>[]) {
    const s = await start({ ...env, LEDGER_DB_SECRET: "only-on-this-machine" }); if (s.url) await s.stop();
    assert.equal(s.url, undefined); assert.match(s.said(), /LEDGER_DB_SECRET is still the one printed/);
  }
  const here = { LEDGER_DB_SECRET: PRINTED, LEDGER_OWNER_URL: `postgres://ledger_owner:${PRINTED}@database:5432/postgres` };
  assert.equal(printedSecret(here), null, "on this machine it is fine");
  assert.equal(printedSecret({ ...here, LEDGER_HTTPS: "1", LEDGER_DB_SECRET: "own" }), "LEDGER_OWNER_PASSWORD");
  assert.equal(printedSecret({ LEDGER_DB_SECRET: "own", LEDGER_HTTPS: "1" }), null);
  const compose = await readFile(new URL("../../../docker-compose.yml", import.meta.url), "utf8");
  for (const name of ["LEDGER_HTTPS", "LEDGER_PROXY"]) assert.equal(compose.split(`      ${name}:\n`).length, 3, `${name} reaches both containers`);
  assert.deepEqual(new Set([...compose.matchAll(/:-([^}]+)}/g)].map((m) => m[1])), new Set([PRINTED]));
});
test("over HTTPS a cookie has a name that a browser takes from this host alone", async () => {
  const secure = build({ secureCookies: true, admin: db.admin }), headers = { "x-ledger-client": "web" };
  const signIn = async (url: string, email: string) => String((await secure.inject({ method: "POST", url, headers, payload: { email, password: PASSWORD } })).headers["set-cookie"]);
  await db.owner.query("SELECT app.staff_add('team@staff.test', 'Team', 'support', $1)", [await hashPassword(PASSWORD)]);
  const person = await signIn("/v1/sessions", EMAIL), team = await signIn("/admin/v1/sessions", "team@staff.test");
  assert.match(person, /^__Host-ledger_session=[^;]+; Path=\/; .*; Secure$/); assert.match(team, /^__Secure-ledger_staff=[^;]+; Path=\/admin; .*; Secure$/);
  for (const [url, cookie] of [["/v1/me", person], ["/admin/v1/me", team]] as const) assert.equal((await secure.inject({ url, headers: { cookie: cookie.split(";")[0]! } })).statusCode, 200, url);
  assert.equal((await secure.inject({ url: "/v1/me", headers: { cookie: person.split(";")[0]!.replace("__Host-", "") } })).statusCode, 401, "the plain name counts for nothing");
  await secure.close();
});
test("the sample people never join a server for real people", async () => {
  assert.equal(await refuseSample(db.owner, {}), null, "this machine, with nobody but invented people");
  for (const env of [{ LEDGER_HTTPS: "1" }, { LEDGER_PROXY: "10.0.0.5" }]) assert.match((await refuseSample(db.owner, env))!, /a server for real people/);
  await db.owner.query("SELECT app.staff_add('someone@studio.example', 'Someone', 'support', $1)", [await hashPassword(PASSWORD)]);
  assert.match((await refuseSample(db.owner, {}))!, /LEDGER_DATABASE/, "a real address is here already");
});
