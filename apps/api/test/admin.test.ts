import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import { hashPassword } from "../src/password.ts";
import { seedAccount } from "../src/seed.ts";
import { buildServer } from "../src/server.ts";

const PASSWORD = "synthetic pass phrase", FIRST = "AAAAA-BBBBB-CCCCC-DDDDD";
let db: Awaited<ReturnType<typeof createTestDatabase>>, server: ReturnType<typeof buildServer>, storage: string;
let person: Awaited<ReturnType<typeof seedAccount>>, token: string;
const cookie: Record<string, string> = {}, staffId: Record<string, string> = {};
async function admin(method: "GET" | "POST" | "DELETE", path: string, who: string | null, payload?: object, headers: Record<string, string> = { "x-ledger-client": "web" }) {
  const r = await server.inject({ method, url: `/admin/v1${path}`, ...(payload ? { payload } : {}), headers: { ...headers, ...(who ? { cookie: cookie[who] } : {}) } });
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null, code: r.body ? JSON.parse(r.body).error?.code : undefined, setCookie: r.headers["set-cookie"] as string | undefined };
}
async function signIn(who: string, password: string) {
  const r = await admin("POST", "/sessions", null, { email: `${who}@staff.test`, password });
  if (r.setCookie) cookie[who] = r.setCookie.split(";")[0]!;
  return r;
}
const mine = async () => (await server.inject({ method: "GET", url: "/v1/me", headers: { authorization: `Bearer ${token}` } })).statusCode;
const personSignsIn = async () => { const r = await server.inject({ method: "POST", url: "/v1/sessions", payload: { email: person.email, password: PASSWORD } }); token = r.json().token ?? token; return { status: r.statusCode, code: r.json().error?.code }; };

before(async () => {
  db = await createTestDatabase("admin"); storage = await mkdtemp(join(tmpdir(), "ledger-admin-"));
  server = buildServer({ app: db.app, extractor: db.extractor, admin: db.admin, providers: [new MockProvider()], storageDir: storage, now: () => new Date("2026-12-23T12:00:00Z") });
  person = await seedAccount(db, "GB", "person@example.test", PASSWORD);
  await personSignsIn();
  const hash = await hashPassword(FIRST);
  for (const [who, role] of [["ada", "admin"], ["sam", "support"]] as const) staffId[who] = (await db.owner.query("SELECT app.staff_add($1,$2,$3,$4) AS id", [`${who}@staff.test`, who, role, hash])).rows[0].id;
});
after(async () => { await server.close(); await db.close(); await rm(storage, { recursive: true, force: true }); });

test("the admin role cannot read a single amount, page or history, whatever the code does", async () => {
  for (const t of ["ledger_entries", "effective_entries", "confirmations", "fx_snapshots", "documents", "extractions", "audit_log", "entry_checks", "sessions", "logins", "invitations", "tenants", "workspaces"]) {
    await assert.rejects(db.admin.query(`SELECT * FROM ${t}`), /permission denied/, t);
  }
  for (const c of ["password_hash", "recovery_sha256", "phone_e164"]) await assert.rejects(db.admin.query(`SELECT ${c} FROM users`), /permission denied/, c);
  await assert.rejects(db.admin.query("UPDATE users SET role = 'owner'"), /permission denied/);
  await assert.rejects(db.admin.query("UPDATE staff SET role = 'admin'"), /permission denied/);
  await assert.rejects(db.app.query("SELECT * FROM staff"), /permission denied/, "and the product's own role cannot see the team");
});
test("a freelancer's sign-in opens nothing in the admin panel", async () => {
  for (const [method, path] of [["GET", "/me"], ["GET", "/people"], ["GET", "/staff"], ["GET", "/log"], ["GET", "/numbers"], ["POST", `/people/${person.userId}/suspend`], ["POST", "/staff"]] as const) {
    const url = `/admin/v1${path}`, headers = { "x-ledger-client": "web" }, payload = path === "/staff" && method === "POST" ? { payload: { email: "x@staff.test", name: "x", role: "admin" } } : {};
    for (const auth of [{ authorization: `Bearer ${token}` }, { cookie: `ledger_session=${token}` }, { cookie: `ledger_staff=${token}` }, {}]) {
      assert.equal((await server.inject({ method, url, ...payload, headers: { ...headers, ...auth } })).statusCode, 401, `${method} ${path}`);
    }
  }
  assert.equal((await admin("POST", "/sessions", null, { email: person.email, password: PASSWORD })).code, "WRONG_SIGN_IN");
});
test("a first password opens only the page that replaces it", async () => {
  for (const who of ["ada", "sam"]) {
    const { status, setCookie } = await signIn(who, FIRST);
    assert.equal(status, 201); assert.match(setCookie!, /HttpOnly; SameSite=Strict/); assert.match(setCookie!, /Path=\/admin/);
    assert.equal((await admin("GET", "/people", who)).code, "NEW_PASSWORD");
    assert.equal((await admin("POST", `/people/${person.userId}/suspend`, who)).code, "NEW_PASSWORD");
    assert.equal((await admin("POST", "/me/password", who, { current: FIRST, password: FIRST })).code, "SAME_PASSWORD");
    assert.equal((await admin("POST", "/me/password", who, { current: FIRST, password: PASSWORD })).status, 204);
    assert.equal((await admin("GET", "/people", who)).status, 200);
  }
});
test("staff see who has an account, and nothing about their money", async () => {
  const { body } = await admin("GET", "/people?search=PERSON", "sam");
  assert.deepEqual(Object.keys(body.people[0]).sort(), ["country", "email", "joinedAt", "name", "region", "role", "suspendedAt", "userId"]);
  assert.equal((await admin("GET", "/people?search=%25", "sam")).body.people.length, 0, "a percent sign is looked for, not used as a wildcard");
  const { countries, days, mail } = (await admin("GET", "/numbers", "sam")).body;
  assert.deepEqual(mail, { mode: "staged", waiting: 0, staged: 0, sent: 0, failed: 0 });
  assert.deepEqual([countries.find((c: any) => c.country === "GB").owners, days.length], [1, 14]);
});
test("support looks, and only an admin changes", async () => {
  for (const [path, payload] of [[`/people/${person.userId}/suspend`, undefined], ["/staff", { email: "eve@staff.test", name: "Eve", role: "admin" }], [`/staff/${staffId.ada}`, { role: "support" }], [`/staff/${staffId.sam}`, { role: "admin" }]] as const) {
    const r = await admin("POST", path, "sam", payload);
    assert.deepEqual([r.status, r.code], [403, "ADMIN_ONLY"], path);
  }
  assert.equal(await mine(), 200);
});
test("a change needs the header that only our own page sends", async () => {
  assert.equal((await admin("POST", `/people/${person.userId}/suspend`, "ada", undefined, {})).code, "CROSS_SITE");
});
test("a suspended person is signed out at once, and their own history says so", async () => {
  assert.equal((await admin("POST", `/people/${person.userId}/suspend`, "ada")).status, 204);
  assert.equal(await mine(), 401);
  assert.deepEqual(await personSignsIn(), { status: 403, code: "SUSPENDED" });
  assert.equal((await admin("POST", `/people/${person.userId}/suspend`, "ada")).status, 404, "nothing left to change");
  assert.equal((await admin("POST", `/people/${person.userId}/restore`, "ada")).status, 204);
  assert.equal((await personSignsIn()).status, 201);
  const { events } = (await server.inject({ method: "GET", url: "/v1/audit", headers: { authorization: `Bearer ${token}` } })).json();
  assert.deepEqual(events.slice(0, 2).map((e: any) => [e.action, e.actorKind]), [["person.restored", "staff"], ["person.suspended", "staff"]]);
  assert.equal((await server.inject({ method: "GET", url: "/v1/audit/check", headers: { authorization: `Bearer ${token}` } })).json().intact, true);
});
test("an admin adds, changes and disables staff, but never themselves", async () => {
  const made = (await admin("POST", "/staff", "ada", { email: "bo@staff.test", name: "Bo", role: "support" })).body;
  assert.match(made.password, /^[0-9A-Z-]{23}$/);
  assert.equal((await admin("POST", "/staff", "ada", { email: "BO@staff.test", name: "Bo", role: "support" })).code, "EMAIL_TAKEN");
  assert.equal((await admin("POST", `/staff/${staffId.ada}`, "ada", { role: "support" })).code, "NOT_YOURSELF");
  await signIn("bo", made.password); await admin("POST", "/me/password", "bo", { current: made.password, password: PASSWORD });
  assert.equal((await admin("POST", `/staff/${made.staffId}`, "ada", { role: "admin" })).status, 204);
  assert.equal((await admin("GET", "/people", "bo")).status, 401, "a changed role means a new sign-in");
  await signIn("bo", PASSWORD);
  const both = await Promise.all([admin("POST", `/staff/${staffId.ada}`, "bo", { disabled: true }), admin("POST", `/staff/${made.staffId}`, "ada", { disabled: true })]);
  assert.equal(both.filter((r) => r.status === 204).length, 1, "two admins cannot remove each other and leave nobody");
  const left = both[0]!.status === 204 ? "bo" : "ada", gone = left === "bo" ? "ada" : "bo";
  assert.equal((await signIn(gone, PASSWORD)).code, "WRONG_SIGN_IN");
  cookie.left = cookie[left]!;
});
test("every change staff make is in a log that cannot be edited", async () => {
  const { events, check } = (await admin("GET", "/log", "left")).body;
  assert.equal(check.brokenAt, null); assert.equal(check.events, events.length);
  assert.deepEqual([...new Set(events.map((e: any) => e.action))].sort(), ["numbers.read", "people.listed", "person.restored", "person.suspended", "staff.added", "staff.disabled", "staff.password", "staff.role"]);
  await assert.rejects(db.owner.query("DELETE FROM staff_log"), /APPEND_ONLY/);
  await assert.rejects(db.admin.query("INSERT INTO staff_log (action) VALUES ('x')"), /permission denied/);
  assert.doesNotMatch(JSON.stringify((await db.owner.query("SELECT detail FROM staff_log")).rows), /@|synthetic/i);
});
test("a look at people or the staff log is written down, and a direct table read is not", async () => {
  const before = (await db.owner.query("SELECT count(*)::int AS n FROM staff_log")).rows[0].n as number;
  assert.equal((await admin("GET", "/people?search=PERSON", "sam")).status, 200);
  assert.equal((await admin("GET", "/staff", "sam")).status, 200);
  const listed = (await db.owner.query("SELECT action, detail FROM staff_log ORDER BY seq DESC LIMIT 2")).rows;
  assert.deepEqual(listed.map((r) => r.action), ["staff.listed", "people.listed"]);
  assert.equal(listed[1].detail.searched, true);
  assert.doesNotMatch(JSON.stringify(listed), /@|person@example/i);
  // 008 still lets ledger_admin SELECT users and ai_usage with staff_read USING (true).
  assert.ok((await db.admin.query("SELECT email FROM users")).rowCount! > 0);
  assert.equal((await db.owner.query("SELECT count(*)::int AS n FROM staff_log")).rows[0].n, before + 2);
  const adminDb = await db.admin.connect();
  try {
    await adminDb.query("SELECT set_config('app.staff_id', $1, false)", [staffId.sam]);
    await assert.rejects(adminDb.query(`SELECT app.staff_note_read('people.listed', '{"email":"x@example.test"}')`), /no address|BAD_REQUEST/);
  } finally {
    await adminDb.query("SELECT set_config('app.staff_id', '', false)").catch(() => {});
    adminDb.release();
  }
});
test("guessing a team member's password from elsewhere does not lock them out", async () => {
  const guess = (from: string, password: string) => server.inject({ method: "POST", url: "/admin/v1/sessions", remoteAddress: from, headers: { "x-ledger-client": "web" }, payload: { email: "sam@staff.test", password } });
  for (let i = 0; i < 12; i++) assert.equal((await guess(`198.51.100.${i}`, "wrong")).statusCode, 401);
  assert.equal((await guess("192.0.2.90", PASSWORD)).statusCode, 201);
  for (let i = 0; i < 5; i++) await guess("198.51.100.200", "wrong");
  assert.equal((await guess("198.51.100.200", PASSWORD)).statusCode, 429, "the one who guesses still waits");
});
test("a sign-in that checked the old password does not outlive a change of password", async () => {
  await db.owner.query("SELECT app.staff_add('race@staff.test', 'Race', 'support', $1)", [await hashPassword(FIRST)]);
  const other = await hashPassword(PASSWORD), hold = await db.owner.connect();
  try {
    await hold.query("BEGIN"); await hold.query("LOCK TABLE staff_sessions IN EXCLUSIVE MODE");
    const late = signIn("race", FIRST);
    while (!(await db.owner.query("SELECT 1 FROM pg_locks WHERE NOT granted AND relation = 'staff_sessions'::regclass")).rowCount) await new Promise((r) => setTimeout(r, 20));
    await hold.query("UPDATE staff SET password_hash = $1 WHERE email = 'race@staff.test'", [other]); await hold.query("COMMIT");
    const r = await late; assert.deepEqual([r.status, r.code], [401, "WRONG_SIGN_IN"]);
  } finally { hold.release(); }
  assert.equal((await signIn("race", PASSWORD)).status, 201);
});
