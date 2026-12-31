import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import { createLog } from "../src/log.ts";
import { seedAccount } from "../src/seed.ts";
import { buildServer } from "../src/server.ts";

const PASSWORD = "synthetic pass phrase", lines: string[] = [], token: Record<string, string> = {};
let db: Awaited<ReturnType<typeof createTestDatabase>>, server: ReturnType<typeof buildServer>;
const raw = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, who?: string, payload?: object, remoteAddress = "127.0.0.1") => server.inject({ method, url, remoteAddress, ...(payload ? { payload } : {}), headers: who ? { authorization: `Bearer ${token[who]}` } : {} });
const make = async (who: string, language = "en") => { const r = await raw("POST", "/v1/calendar-link", who, { language }); assert.equal(r.statusCode, 201); return r.json().path as string; };
const whole = (text: string) => text.replaceAll("\r\n ", "");
const wrong = `/calendar/${"A".repeat(43)}.ics`;

before(async () => {
  db = await createTestDatabase("reminders");
  server = buildServer({ app: db.app, extractor: db.extractor, admin: db.admin, providers: [new MockProvider()], storageDir: "/nowhere", now: () => new Date("2026-12-23T12:00:00Z"), log: createLog((l) => lines.push(l)) });
  for (const [who, country] of [["owner", "GB"], ["other", "GB"], ["egypt", "EG"], ["japan", "JP"]] as const) {
    await seedAccount(db, country, `${who}@example.test`, PASSWORD);
    token[who] = (await raw("POST", "/v1/sessions", undefined, { email: `${who}@example.test`, password: PASSWORD })).json().token;
  }
});
after(async () => { await server.close(); await db.close(); });

test("every reminder starts off, and each person has their own", async () => {
  const get = async (who: string) => (await raw("GET", "/v1/reminders", who)).json(), put = (daysAhead: unknown, web: unknown) => raw("PUT", "/v1/reminders", "owner", { daysAhead, web });
  const off = { daysAhead: null, web: false, email: false, emailDelivery: "staged", calendar: null };
  assert.deepEqual(await get("owner"), off);
  for (const [d, w] of [[2, false], ["7", false], [7, "yes"], [0, false]]) assert.equal((await put(d, w)).statusCode, 400);
  assert.equal((await put(null, true)).json().error.code, "DAYS_NEEDED");
  assert.deepEqual((await put(7, true)).json(), { ...off, daysAhead: 7, web: true }); await put(7, true);
  assert.deepEqual([await get("owner"), await get("other")], [{ ...off, daysAhead: 7, web: true }, off]);
  assert.equal((await raw("GET", "/v1/audit", "owner")).json().events.filter((e: any) => e.action === "reminders.changed").length, 1, "the same choice twice is one change");
  for (const url of ["/v1/reminders", "/v1/deadlines.ics"]) assert.equal((await raw("GET", url)).statusCode, 401);
});
test("a private calendar address holds the dates and their source, and no amount and no name", async () => {
  await raw("POST", "/v1/entries", "owner", { date: "2026-11-02", description: "Synthetic Client Ltd", direction: "in", amount: "48213.77", currency: "GBP", key: randomUUID() });
  const path = await make("owner"), r = await raw("GET", path), text = whole(r.body);
  assert.match(path, /^\/calendar\/[\w-]{43}\.ics$/);
  assert.deepEqual([r.statusCode, r.headers["cache-control"], r.headers["content-type"]], [200, "private, no-store", "text/calendar; charset=utf-8"]);
  assert.match(text, /DTSTART;VALUE=DATE:20270131\r\n/); assert.match(text, /URL:https:\/\/www\.gov\.uk\//); assert.match(text, /TRIGGER:-P6DT15H/);
  assert.doesNotMatch(text, /48213|48,213|Synthetic|GBP|£|example\.test/);
  const mine = await raw("GET", "/v1/deadlines.ics", "owner"); assert.equal(mine.body, r.body); assert.match(String(mine.headers["content-disposition"]), /tax-dates-gb\.ics/);
  const arabic = whole((await raw("GET", await make("egypt", "ar"))).body); assert.match(arabic, /SUMMARY;LANGUAGE=ar:[^\r]*[\u0600-\u06FF]/); assert.doesNotMatch(arabic, /VALARM/, "no days were chosen");
  assert.equal(new Set(text.match(/UID:.+/g)).size, text.match(/BEGIN:VEVENT/g)!.length);
  assert.doesNotMatch((await raw("GET", await make("japan"))).body, /VEVENT/);
});
test("a wrong address, an ended one and an old one get the same answer", async () => {
  const none = await raw("GET", wrong), same = async (url: string) => { const r = await raw("GET", url); assert.deepEqual([r.statusCode, r.body, r.headers["cache-control"]], [404, none.body, "private, no-store"], url); };
  assert.equal(none.statusCode, 404); await same("/calendar/x"); await same("/calendar/%00.ics");
  const old = await make("owner"), fresh = await make("owner");
  await same(old); assert.equal((await raw("GET", fresh)).statusCode, 200);
  const theirs = await make("other"); assert.equal((await raw("DELETE", "/v1/calendar-link", "other")).statusCode, 204);
  await same(theirs); assert.equal((await raw("GET", fresh)).statusCode, 200, "someone else's end is not mine");
  assert.equal((await raw("DELETE", "/v1/calendar-link", "other")).statusCode, 404);
  assert.equal((await raw("GET", "/v1/reminders", "other")).json().calendar, null);
  const hold = (at: string) => db.owner.query(`SET app.actor_kind = 'system'; UPDATE users SET suspended_at = ${at} WHERE email = 'owner@example.test'; RESET app.actor_kind`);
  await hold("now()"); await same(fresh);
  await hold("NULL"); assert.equal((await raw("GET", fresh)).statusCode, 200);
});
test("guessing at addresses is slowed down, and a calendar that works is not", async () => {
  const path = await make("owner"), from = "203.0.113.9", seen = [];
  for (let i = 0; i < 32; i++) seen.push((await raw("GET", wrong, undefined, undefined, from)).statusCode);
  assert.deepEqual([seen[0], seen.at(-1)], [404, 429]); assert.equal((await raw("GET", path, undefined, undefined, from)).statusCode, 200);
});
test("the secret of a calendar is in no log and no table, and closing the account ends it", async () => {
  const path = await make("egypt"), secret = path.slice(10, -4);
  await raw("GET", path); await raw("GET", `${path}/more`); createLog((l) => lines.push(l))("error", "failed", { message: `GET ${path} broke` });
  assert.ok(lines.some((l) => l.includes('"/calendar/:file"')) && lines.some((l) => l.includes("GET /calendar/[secret] broke"))); assert.ok(lines.every((l) => !l.includes(secret)));
  const kept = JSON.stringify([(await db.owner.query("SELECT c::text FROM calendar_links c")).rows, (await db.owner.query("SELECT a::text FROM audit_log a")).rows]); assert.ok(!kept.includes(secret));
  assert.equal((await raw("POST", "/v1/me/close", "egypt", { password: PASSWORD })).statusCode, 204);
  assert.equal((await raw("GET", path)).statusCode, 404); assert.equal((await db.owner.query("SELECT 1 FROM calendar_links WHERE country_code = 'EG' AND ended_at IS NULL")).rowCount, 0);
});
