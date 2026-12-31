import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase, openDatabase } from "@ledger/db";
import { type Mail, type Mailer, stagedMailer } from "@ledger/notify/mail";
import { postReminders } from "../src/outbox.ts";
import { seedAccount } from "../src/seed.ts";
import { buildServer } from "../src/server.ts";

const PASSWORD = "synthetic pass phrase", NONE = { added: 0, staged: 0, sent: 0, again: 0, failed: 0, dropped: 0 };
let db: Awaited<ReturnType<typeof createTestDatabase>>, second: Awaited<ReturnType<typeof openDatabase>>, server: ReturnType<typeof buildServer>, today = "2027-01-20", token = "", n = 0;
const clock = () => new Date(`${today}T12:00:00Z`), run = (mailer: Mailer = stagedMailer, d = db) => postReminders(d.keeper, mailer, clock);
const call = (method: "GET" | "PUT" | "POST", url: string, payload?: object, t = token) => server.inject({ method, url, ...(payload ? { payload } : {}), headers: { authorization: `Bearer ${t}` } });
const choose = async (body: object) => { const r = await call("PUT", "/v1/reminders", { daysAhead: 14, web: false, email: true, ...body }); assert.equal(r.statusCode, 200, r.body); return r.json(); };
const rows = async () => (await db.owner.query("SELECT state, tries, days_ahead AS days, language, due_date AS due FROM outbox ORDER BY made_at, days_ahead")).rows;
const states = async () => [...new Set((await rows()).map((r) => r.state))];
const owner = (sql: string) => db.owner.query(`SET app.actor_kind = 'system'; ${sql}; RESET app.actor_kind`);
/** Stands for a real one, which does not exist. It keeps what it was given. */
const pretend = (send: () => Promise<"sent"> = async () => "sent") => { const got: Mail[] = [], keys: string[] = []; return { got, keys, mode: "staged" as const, send: async (m: Mail, key: string) => { got.push(m); keys.push(key); return send(); } }; };
const later = () => db.owner.query("UPDATE outbox SET next_at = now() WHERE state = 'waiting'");

before(async () => {
  db = await createTestDatabase("outbox"); second = await openDatabase(db.name);
  server = buildServer({ app: db.app, extractor: db.extractor, providers: [new MockProvider()], storageDir: "/nowhere", now: clock });
});
after(async () => { await server.close(); await second.close(); await db.close(); });
/** One person with the only choice and an empty outbox. In the United Kingdom 31 January is 11 days away. */
beforeEach(async () => {
  today = "2027-01-20"; await owner("DELETE FROM outbox; DELETE FROM reminder_settings");
  const email = `post-${++n}@example.test`; await seedAccount(db, "GB", email, PASSWORD);
  token = (await call("POST", "/v1/sessions", { email, password: PASSWORD }, "x")).json().token;
});

test("email starts off, needs a number of days, and an app that does not know it leaves it alone", async () => {
  const get = async () => (await call("GET", "/v1/reminders")).json(), old = (daysAhead: number | null) => call("PUT", "/v1/reminders", { daysAhead, web: false });
  assert.deepEqual(await get(), { daysAhead: null, web: false, email: false, emailDelivery: "staged", calendar: null });
  assert.equal((await call("PUT", "/v1/reminders", { daysAhead: null, web: false, email: true })).json().error.code, "DAYS_NEEDED");
  assert.equal((await call("PUT", "/v1/reminders", { daysAhead: 7, web: false, email: "yes" })).statusCode, 400);
  assert.equal((await old(7)).json().email, false); assert.equal((await choose({ language: "ar" })).email, true);
  assert.equal((await old(14)).json().email, true); assert.equal((await db.owner.query("SELECT language FROM reminder_settings")).rows[0].language, "ar");
  assert.equal((await old(null)).json().email, false, "no days, no reminder"); assert.equal((await old(7)).json().email, false);
});
test("a date is prepared once, on a second run and with two servers at once, and nobody else gets a row", async () => {
  assert.deepEqual(await run(), NONE, "nobody chose it"); await choose({});
  const both = await Promise.all([run(), run(stagedMailer, second), run()]), made = await rows();
  assert.ok(made.length > 0); assert.deepEqual([both.reduce((s, r) => s + r.added, 0), both.reduce((s, r) => s + r.staged, 0)], [made.length, made.length]);
  assert.ok(made.every((r) => r.state === "staged" && r.tries === 1 && r.due >= today && r.due <= "2027-02-03"), JSON.stringify(made));
  assert.deepEqual(await run(), NONE); assert.equal((await rows()).length, made.length);
});
test("the message is in the language of the choice, and the row holds no address and no text", async () => {
  const mail = pretend(); await choose({ language: "ar" }); const { sent, added } = await run(mail);
  assert.ok(sent > 0 && sent === added); assert.ok(mail.got.every((m) => m.to === `post-${n}@example.test` && m.language === "ar" && /[\u0600-\u06FF]/.test(m.subject) && /31 يناير 2027/.test(m.text)), JSON.stringify(mail.got));
  assert.doesNotMatch(JSON.stringify((await db.owner.query("SELECT o::text FROM outbox o")).rows), /@|يناير|https/); assert.deepEqual(await states(), ["sent"]);
});
test("another number of days, switching off, a hold and leaving drop what waits, and coming back brings it once", async () => {
  const broken = pretend(async () => { throw new Error("refused post@example.test"); }), wait = async () => { await run(broken); assert.ok((await states()).includes("waiting")); };
  await choose({}); await wait(); await choose({ daysAhead: 7 }); assert.deepEqual(await states(), ["dropped"]); assert.deepEqual(await run(), NONE, "11 days is not within 7");
  await choose({ daysAhead: 30 }); await wait(); await choose({ daysAhead: 30, email: false }); assert.deepEqual(await states(), ["dropped"]); assert.deepEqual(await run(), NONE);
  await choose({ daysAhead: 30 }); const back = await run(); assert.ok(back.added > 0); assert.equal(back.staged, 0, "the wait it had still counts"); await later(); assert.deepEqual(await run(), { ...NONE, staged: back.added });
  await owner("DELETE FROM outbox"); await wait();
  await owner(`UPDATE users SET suspended_at = now() WHERE email = 'post-${n}@example.test'`); assert.deepEqual(await states(), ["dropped"]); await later(); assert.deepEqual(await run(), NONE);
  await owner(`UPDATE users SET suspended_at = NULL WHERE email = 'post-${n}@example.test'`); await run(broken); await later(); await run(broken); assert.ok((await states()).includes("waiting"));
  assert.equal((await call("POST", "/v1/me/close", { password: PASSWORD })).statusCode, 204); assert.deepEqual(await states(), ["dropped"]); assert.deepEqual(await run(), NONE);
});
test("someone told of a date is not told again because they chose more days", async () => {
  today = "2027-01-28"; await choose({ daysAhead: 7 }); const first = await run(); assert.ok(first.staged > 0);
  await choose({ daysAhead: 14 }); await run(); assert.equal((await rows()).filter((r) => r.due === "2027-01-31" && r.days === 14).length, 0);
});
test("a day that has passed is neither prepared nor sent, and the last day still is", async () => {
  today = "2027-01-31"; await choose({ daysAhead: 1 }); const last = await run(pretend(async () => { throw new Error("down"); })); assert.ok(last.again > 0);
  today = "2027-02-01"; await later(); const mail = pretend(), after = await run(mail);
  assert.ok(after.dropped > 0); assert.equal(mail.got.length, 0); assert.deepEqual([after.added, await states()], [0, ["dropped"]]);
});
test("three tries with longer waits, then failed, and a server that stopped after sending does not send for ever", async () => {
  const wait = async () => Math.round((await db.owner.query("SELECT extract(epoch FROM max(next_at) - now()) / 60 AS m FROM outbox")).rows[0].m);
  const broken = pretend(async () => { throw new Error("down"); }); await choose({});
  const waits: number[] = []; for (let i = 0; i < 2; i++) { assert.ok((await run(broken)).again > 0); waits.push(await wait()); assert.deepEqual(await run(broken), NONE, "not before its time"); await later(); }
  assert.deepEqual(waits, [50, 250]); assert.ok((await run(broken)).failed > 0); await later(); assert.deepEqual(await run(broken), NONE); assert.deepEqual(await states(), ["failed"]);
  assert.ok(new Set(broken.keys).size * 3 === broken.keys.length, "the same key each time");
  // Taken and never answered: what a crash leaves behind.
  await owner("DELETE FROM outbox"); await run(broken); let taken = 1;
  for (let i = 0; i < 5; i++) { await later(); if ((await db.keeper.query("SELECT * FROM app.outbox_take(20)")).rowCount) taken++; }
  assert.equal(taken, 3); assert.deepEqual(await states(), ["failed"]);
  const { rows: [r] } = await db.owner.query("SELECT outbox_id AS id FROM outbox LIMIT 1"), done = async (t: number, how: string) => (await db.keeper.query("SELECT app.outbox_done($1, $2, $3) AS s", [r.id, t, how])).rows[0].s;
  assert.equal(await done(3, "staged"), null, "an ended row does not move"); assert.equal(await done(1, "sent"), "sent", "unless the message did leave"); await assert.rejects(done(1, "read"), /BAD_REQUEST/);
});
