import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import { FREE_TRIES, senderOf, emailKey, newCode } from "../src/accounts.ts";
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
  assert.match(me.body.userId, /^[0-9a-f-]{36}$/);
  assert.deepEqual(me.body, { userId: me.body.userId, email: made.email, name: "Synthetic Person", role: "owner", country: "EG", region: "me-central", homeCurrency: "EGP" });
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
test("one IPv6 line is one address, however many it uses", async () => {
  for (const [a, b] of [["2001:db8:1:2::1", "2001:0DB8:0001:0002:ffff:1:2:3"], ["2001:db8::1", "2001:db8:0:0:9::"], ["::1", "0:0:0:0:5:6:7:8"], ["fe80::1%eth0", "fe80::2"], ["::ffff:192.0.2.7", "192.0.2.7"]] as const) assert.equal(senderOf(a), senderOf(b), `${a} and ${b}`);
  for (const [a, b] of [["2001:db8:1:2::1", "2001:db8:1:3::1"], ["192.0.2.7", "192.0.2.8"], ["2001:db8::1", "2001:db8:0:1::1"]] as const) assert.notEqual(senderOf(a), senderOf(b), `${a} and ${b}`);
  const statuses: number[] = [];
  for (let i = 0; i <= FREE_TRIES.address; i++) statuses.push((await call("POST", "/v1/sessions", { email: `line${i}@example.test`, password: "x" }, { from: `2001:db8:77:1::${i + 1}` })).status);
  assert.deepEqual([statuses.at(-2), statuses.at(-1)], [401, 429]);
  assert.equal((await call("POST", "/v1/sessions", { email: "line@example.test", password: "x" }, { from: "2001:db8:77:2::1" })).status, 401, "the next line is not touched");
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
  const wrong = await call("POST", "/v1/recovery", { email: made.email, code: newCode(), password: "another pass phrase" });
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
  assert.equal((await change(PASSWORD)).status, 201);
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

test("renewing one token many times at once gives one session, and none outlives a new password", async () => {
  const made = await signUp("GB", { headers: WEB }), jar = String(made.headers["set-cookie"]).split(";")[0]!;
  // The person's row is held until all four are past the first look at their token, so they really do meet.
  const hold = await db.owner.connect(); await hold.query("BEGIN"); await hold.query("SELECT 1 FROM users WHERE email = $1 FOR UPDATE", [made.email]);
  const renewing = Promise.all([1, 2, 3, 4].map(() => call("POST", "/v1/sessions/renew", undefined, { cookie: jar, headers: WEB })));
  while ((await db.owner.query("SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'")).rows[0].n < 4) await new Promise((r) => setTimeout(r, 10));
  await hold.query("COMMIT"); hold.release();
  const tries = await renewing;
  assert.deepEqual(tries.map((r) => r.status).sort(), [201, 401, 401, 401]);
  assert.ok(tries.every((r) => r.status === 201 || !r.headers["set-cookie"]), "a refused renewal hands out nothing");
  assert.equal((await db.owner.query("SELECT 1 FROM sessions s JOIN logins USING (user_id) WHERE email_sha256 = $1", [emailKey(made.email)])).rowCount, 1);

  for (let round = 0; round < 6; round++) {
    const { email } = await signUp(), copied = (await call("POST", "/v1/sessions", { email, password: PASSWORD })).body.token, own = (await call("POST", "/v1/sessions", { email, password: PASSWORD })).body.token;
    const renewals = (async () => { let token = copied; for (;;) { const r = await call("POST", "/v1/sessions/renew", undefined, { token }); if (r.status !== 201) return token; token = r.body.token; } })();
    assert.equal((await call("POST", "/v1/me/password", { current: PASSWORD, password: "a newer pass phrase" }, { token: own })).status, 201);
    assert.equal((await call("GET", "/v1/me", undefined, { token: await renewals })).status, 401);
    await db.owner.query("DELETE FROM sign_in_attempts");
  }
});
test("a full office can sign in, and wrong tries from its address still count", async () => {
  const { email } = await signUp();
  for (let i = 0; i < FREE_TRIES.address + 5; i++) assert.equal((await call("POST", "/v1/sessions", { email, password: PASSWORD }, { from: "192.0.2.50" })).status, 201, `sign-in ${i + 1}`);
  let last = 0;
  for (let i = 0; i <= FREE_TRIES.address; i++) last = (await call("POST", "/v1/sessions", { email: `other${i}@example.test`, password: "x" }, { from: "192.0.2.50" })).status;
  assert.equal(last, 429);
});
test("behind a proxy, what the caller writes in the header changes nothing", async () => {
  const behind = buildServer({ app: db.app, extractor: db.extractor, providers: [new MockProvider()], storageDir: "/nonexistent", trustProxy: "loopback" });
  const guess = async (i: number, real: string) => (await behind.inject({ method: "POST", url: "/v1/sessions", remoteAddress: "127.0.0.1", headers: { "x-forwarded-for": `198.51.100.${i}, ${real}` }, payload: { email: "someone@example.test", password: "x" } })).statusCode;
  for (let i = 0; i < FREE_TRIES.pair; i++) assert.equal(await guess(i, "192.0.2.60"), 401);
  assert.equal(await guess(99, "192.0.2.60"), 429);
  assert.equal(await guess(99, "192.0.2.61"), 401, "another person behind the same proxy is not held up");
  await behind.close();
});
test("recovery on an account that is on hold changes nothing, so the code still works afterwards", async () => {
  const made = await signUp(), hold = (on: boolean) => db.owner.query(`SET app.actor_kind = 'system'; UPDATE users SET suspended_at = ${on ? "now()" : "NULL"} WHERE email = '${made.email}'; RESET app.actor_kind`);
  const recover = () => call("POST", "/v1/recovery", { email: made.email, code: made.body.recoveryCode, password: "another pass phrase" });
  await hold(true); const held = await recover(); assert.deepEqual([held.status, held.body.error.code], [403, "SUSPENDED"]);
  await hold(false); assert.equal((await recover()).status, 201);
});
test("a lost recovery code is replaced with the password, and the old one stops working", async () => {
  const made = await signUp(), fresh = (password: string) => call("POST", "/v1/me/recovery-code", { password }, { token: made.body.token });
  assert.equal((await fresh("wrong")).status, 401);
  const { body: { recoveryCode } } = await fresh(PASSWORD);
  const recover = (code: string) => call("POST", "/v1/recovery", { email: made.email, code, password: "another pass phrase" });
  assert.equal((await recover(made.body.recoveryCode)).status, 401);
  assert.equal((await recover(recoveryCode)).status, 201);
});
test("a window that belongs to someone else writes nothing into this ledger", async () => {
  const a = await signUp(), b = await signUp();
  const { body: { userId } } = await call("GET", "/v1/me", undefined, { token: a.body.token });
  const entry = { date: "2026-10-01", description: "Retainer", direction: "in", amount: "10.00", currency: "GBP" };
  const wrong = await call("POST", "/v1/entries", entry, { token: b.body.token, headers: { "x-ledger-person": userId } });
  assert.deepEqual([wrong.status, wrong.body.error.code], [409, "OTHER_PERSON"]);
  assert.equal((await call("GET", "/v1/entries", undefined, { token: b.body.token })).body.entries.length, 0);
  assert.equal((await call("POST", "/v1/entries", entry, { token: a.body.token, headers: { "x-ledger-person": userId } })).status, 201);
});
test("no answer about a person may be kept by a browser", async () => {
  const { body: { token } } = await signUp();
  for (const url of ["/v1/me", "/v1/overview", "/v1/entries", "/v1/entries.csv", "/v1/documents"]) assert.equal((await server.inject({ method: "GET", url, headers: { authorization: `Bearer ${token}` } })).headers["cache-control"], "no-store", url);
});
test("a new password brings a new recovery code, so one made before it opens nothing, and the history shows both steps", async () => {
  const made = await signUp(), o = { token: made.body.token };
  const { body: { recoveryCode: taken } } = await call("POST", "/v1/me/recovery-code", { password: PASSWORD }, o);
  const changed = await call("POST", "/v1/me/password", { current: PASSWORD, password: "a newer pass phrase" }, o);
  const recover = async (code: string) => (await call("POST", "/v1/recovery", { email: made.email, code, password: "another pass phrase" })).status;
  assert.equal(await recover(taken), 401);
  assert.deepEqual((await call("GET", "/v1/audit", undefined, o)).body.events.slice(0, 2).map((e: { action: string }) => e.action), ["password.changed", "recovery.changed"]);
  assert.equal(await recover(changed.body.recoveryCode), 201);
});
test("a code or a password asked for with a password that is replaced meanwhile changes nothing", async () => {
  for (const [path, body] of [["recovery-code", { password: PASSWORD }], ["password", { current: PASSWORD, password: "a newer pass phrase" }]] as const) {
    const made = await signUp(), kept = async () => (await db.owner.query("SELECT password_hash, recovery_sha256 FROM users WHERE email = $1", [made.email])).rows[0];
    // The row is held by someone who replaces the password, until the request has checked the old one and waits.
    const hold = await db.owner.connect(); await hold.query("BEGIN"); await hold.query("SET LOCAL app.actor_kind = 'system'"); await hold.query("UPDATE users SET password_hash = '$argon2id$replaced' WHERE email = $1", [made.email]);
    const late = call("POST", `/v1/me/${path}`, body, { token: made.body.token });
    while (!(await db.owner.query("SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'")).rowCount) await new Promise((r) => setTimeout(r, 10));
    const { recovery_sha256 } = await kept(); await hold.query("COMMIT"); hold.release();
    assert.equal((await late).status, 401, path);
    assert.deepEqual(await kept(), { password_hash: "$argon2id$replaced", recovery_sha256 });
  }
});
test("a password that many people use, or that is only the person's email name or the product's, is refused at every door", async () => {
  const made = await signUp(), o = { token: made.body.token };
  const code = async (method: "POST", url: string, body: object, as: Options = {}) => { const r = await call(method, url, body, as); return [r.status, r.body?.error?.code]; }, no = [422, "COMMON_PASSWORD"];
  const join = (email: string, password: string) => ({ email, password, name: "Synthetic Person", country: "GB" });
  for (const password of ["password123", "1234567890", "PassWord123", "Keepside2026!", "mona.sample99", "MonaSample-mona"]) assert.deepEqual(await code("POST", "/v1/accounts", join("mona.sample@example.test", password)), no, password);
  const { body: { code: invitation } } = await call("POST", "/v1/invitations", undefined, o);
  assert.deepEqual(await code("POST", "/v1/invitations/accept", { code: invitation, email: "helper@example.test", name: "Synthetic Person", password: "password123" }), no);
  assert.deepEqual(await code("POST", "/v1/recovery", { email: made.email, code: made.body.recoveryCode, password: "password123" }), no);
  assert.deepEqual(await code("POST", "/v1/me/password", { current: PASSWORD, password: "password123" }, o), no);
  // Nothing was used up or changed on the way, and longer words around a name are fine.
  assert.equal((await call("POST", "/v1/accounts", join("mona.sample@example.test", "mona keeps receipts"))).status, 201);
  assert.equal((await call("POST", "/v1/recovery", { email: made.email, code: made.body.recoveryCode, password: "another pass phrase" })).status, 201);
});
