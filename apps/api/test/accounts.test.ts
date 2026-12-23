import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import { FREE_TRIES, newRecoveryCode } from "../src/accounts.ts";
import { buildServer } from "../src/server.ts";

let db: Awaited<ReturnType<typeof createTestDatabase>>;
let server: ReturnType<typeof buildServer>;
const PASSWORD = "synthetic pass phrase", WEB = { "x-ledger-client": "web" };
type Options = { token?: string; cookie?: string; from?: string; headers?: Record<string, string> };
async function call(method: "GET" | "POST" | "DELETE", url: string, payload?: object, o: Options = {}) {
  const r = await server.inject({ method, url, ...(payload ? { payload } : {}), remoteAddress: o.from ?? "192.0.2.1",
    headers: { ...(o.token ? { authorization: `Bearer ${o.token}` } : {}), ...(o.cookie ? { cookie: o.cookie } : {}), ...o.headers } });
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null, headers: r.headers };
}
let n = 0;
async function signUp(country = "GB", o: Options = {}) {
  const email = `person${++n}@example.test`;
  return { email, ...(await call("POST", "/v1/accounts", { email, password: PASSWORD, name: "Synthetic Person", country }, o)) };
}

before(async () => {
  db = await createTestDatabase("accounts");
  server = buildServer({ app: db.app, extractor: db.extractor, providers: [new MockProvider()], storageDir: "/nonexistent" });
});
beforeEach(() => db.owner.query("DELETE FROM sign_in_attempts"));
after(async () => { await server.close(); await db.close(); });

test("signing up opens an empty workspace in the region of its country", async () => {
  const made = await signUp("EG");
  assert.equal(made.status, 201);
  const me = await call("GET", "/v1/me", undefined, { token: made.body.token });
  assert.deepEqual(me.body, { email: made.email, name: "Synthetic Person", role: "owner", country: "EG", region: "me-central", homeCurrency: "EGP" });
  assert.deepEqual((await call("GET", "/v1/entries", undefined, { token: made.body.token })).body.entries, []);
});
test("an email signs in without naming a workspace, whatever its case", async () => {
  const { email } = await signUp();
  assert.equal((await call("POST", "/v1/sessions", { email: ` ${email.toUpperCase()} `, password: PASSWORD })).status, 201);
});
test("an email has one account, in any country, and a failed sign-up leaves nothing behind", async () => {
  const { email } = await signUp("GB");
  const count = async () => (await db.owner.query("SELECT (SELECT count(*) FROM tenants) + (SELECT count(*) FROM workspaces) + (SELECT count(*) FROM users) AS n")).rows[0].n;
  const before = await count();
  const again = await call("POST", "/v1/accounts", { email: email.toUpperCase(), password: PASSWORD, name: "Someone Else", country: "US" });
  assert.deepEqual([again.status, again.body.error.code], [409, "EMAIL_TAKEN"]);
  assert.equal(await count(), before);
});
test("a short password or a broken email is refused", async () => {
  for (const change of [{ password: "short" }, { email: "nobody" }, { name: "" }, { country: "FR" }]) {
    assert.equal((await call("POST", "/v1/accounts", { email: "x@example.test", password: PASSWORD, name: "X", country: "GB", ...change })).status, 400, JSON.stringify(change));
  }
});
test("guessing a password: the wait starts after five tries, and the right password does not skip it", async () => {
  const { email } = await signUp();
  for (let i = 0; i < FREE_TRIES.pair; i++) assert.equal((await call("POST", "/v1/sessions", { email, password: `guess ${i}` })).status, 401);
  const blocked = await call("POST", "/v1/sessions", { email, password: PASSWORD });
  assert.deepEqual([blocked.status, blocked.body.error.code], [429, "WAIT"]);
  assert.ok(Number(blocked.headers["retry-after"]) > 50);
  assert.equal((await call("POST", "/v1/sessions", { email, password: PASSWORD }, { from: "192.0.2.77" })).status, 201, "the owner can still sign in from elsewhere");
});
test("one address cannot try many accounts, and one account cannot be tried from many addresses", async () => {
  const statuses = [];
  for (let i = 0; i <= FREE_TRIES.address; i++) statuses.push((await call("POST", "/v1/sessions", { email: `list${i}@example.test`, password: "x" }, { from: "192.0.2.9" })).status);
  assert.deepEqual([statuses.at(-2), statuses.at(-1)], [401, 429]);
  const { email } = await signUp();
  let last = 0;
  for (let i = 0; i <= FREE_TRIES.account; i++) last = (await call("POST", "/v1/sessions", { email, password: "x" }, { from: `198.51.100.${i}` })).status;
  assert.equal(last, 429);
});
test("a good sign-in clears the count", async () => {
  const { email } = await signUp();
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < FREE_TRIES.pair - 1; i++) await call("POST", "/v1/sessions", { email, password: "wrong" });
    assert.equal((await call("POST", "/v1/sessions", { email, password: PASSWORD })).status, 201);
  }
});
test("a recovery code works once, ends every session and gives a new code", async () => {
  const made = await signUp();
  const code: string = made.body.recoveryCode;
  assert.match(code, /^([0-9A-HJKMNP-TV-Z]{5}-){3}[0-9A-HJKMNP-TV-Z]{5}$/);
  const wrong = await call("POST", "/v1/recovery", { email: made.email, code: newRecoveryCode(), password: "another pass phrase" });
  assert.deepEqual([wrong.status, wrong.body.error.code], [401, "WRONG_CODE"]);
  const back = await call("POST", "/v1/recovery", { email: made.email, code: code.toLowerCase().replaceAll("-", " "), password: "another pass phrase" });
  assert.equal(back.status, 201);
  assert.notEqual(back.body.recoveryCode, code);
  assert.equal((await call("GET", "/v1/me", undefined, { token: made.body.token })).status, 401);
  assert.equal((await call("POST", "/v1/recovery", { email: made.email, code, password: "third pass phrase" })).status, 401);
  assert.equal((await call("POST", "/v1/sessions", { email: made.email, password: PASSWORD })).status, 401);
  assert.equal((await call("POST", "/v1/sessions", { email: made.email, password: "another pass phrase" })).status, 201);
});
test("neither the email, the password nor the recovery code is stored where it could be read back", async () => {
  const made = await signUp();
  const dump = JSON.stringify((await db.owner.query("SELECT l.*, u.password_hash, u.recovery_sha256 FROM logins l JOIN users u USING (user_id)")).rows, (_, v) => (v?.type === "Buffer" ? Buffer.from(v.data).toString("latin1") : v));
  for (const secret of [made.email, PASSWORD, made.body.recoveryCode, made.body.recoveryCode.replaceAll("-", "")]) assert.ok(!dump.includes(secret));
});
test("the browser gets a cookie its scripts cannot read, and no token", async () => {
  const made = await signUp("GB", { headers: WEB });
  const cookie = String(made.headers["set-cookie"]);
  assert.match(cookie, /; HttpOnly; SameSite=Strict; Max-Age=43200$/);
  assert.equal(made.body.token, undefined);
  const jar = cookie.split(";")[0]!;
  assert.equal((await call("GET", "/v1/me", undefined, { cookie: jar })).status, 200);
  const crossSite = await call("DELETE", "/v1/sessions", undefined, { cookie: jar });
  assert.deepEqual([crossSite.status, crossSite.body.error.code], [403, "CROSS_SITE"]);
  const out = await call("DELETE", "/v1/sessions", undefined, { cookie: jar, headers: WEB });
  assert.equal(out.status, 204);
  assert.match(String(out.headers["set-cookie"]), /^ledger_session=; .*Max-Age=0/);
  assert.equal((await call("GET", "/v1/me", undefined, { cookie: jar })).status, 401);
});
test("a phone swaps its token for a new one, and the old one stops working", async () => {
  const { email } = await signUp();
  const first = (await call("POST", "/v1/sessions", { email, password: PASSWORD, device: "phone" })).body;
  assert.ok(Date.parse(first.expiresAt) > Date.now() + 29 * 86_400_000);
  const next = await call("POST", "/v1/sessions/renew", undefined, { token: first.token });
  assert.equal(next.status, 201);
  assert.equal((await call("GET", "/v1/me", undefined, { token: first.token })).status, 401);
  assert.equal((await call("GET", "/v1/me", undefined, { token: next.body.token })).status, 200);
});
test("changing the password needs the old one and signs out the other devices", async () => {
  const made = await signUp();
  const other = (await call("POST", "/v1/sessions", { email: made.email, password: PASSWORD })).body.token;
  const change = (current: string) => call("POST", "/v1/me/password", { current, password: "a newer pass phrase" }, { token: made.body.token });
  assert.equal((await change("wrong")).status, 401);
  assert.equal((await change(PASSWORD)).status, 204);
  assert.equal((await call("GET", "/v1/me", undefined, { token: other })).status, 401);
  assert.equal((await call("GET", "/v1/me", undefined, { token: made.body.token })).status, 200);
});
test("a closed account frees its email and its old session is dead", async () => {
  const made = await signUp();
  assert.equal((await call("POST", "/v1/me/close", { password: PASSWORD }, { token: made.body.token })).status, 204);
  assert.equal((await call("GET", "/v1/me", undefined, { token: made.body.token })).status, 401);
  assert.equal((await call("POST", "/v1/sessions", { email: made.email, password: PASSWORD })).status, 401);
  assert.equal((await call("POST", "/v1/accounts", { email: made.email, password: PASSWORD, name: "Back again", country: "GB" })).status, 201);
});
