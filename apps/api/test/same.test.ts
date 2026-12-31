/** ADR 0025: one payment on two pages is asked about, and only a person answers. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import { seedAccount } from "../src/seed.ts";
import { buildServer } from "../src/server.ts";

const PASSWORD = "synthetic pass phrase";
let db: Awaited<ReturnType<typeof createTestDatabase>>, server: ReturnType<typeof buildServer>, storage: string;
const token: Record<string, string> = {};
async function call(method: "GET" | "POST", url: string, who: string, payload?: object | Buffer, headers: Record<string, string> = {}) {
  const r = await server.inject({ method, url: `/v1${url}`, ...(payload ? { payload } : {}), headers: { ...(token[who] ? { authorization: `Bearer ${token[who]}` } : {}), ...(Buffer.isBuffer(payload) ? { "content-type": "application/octet-stream" } : {}), ...headers } });
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null } as { status: number; body: any };
}
before(async () => {
  db = await createTestDatabase("same"); storage = await mkdtemp(join(tmpdir(), "ledger-same-"));
  server = buildServer({ app: db.app, extractor: db.extractor, providers: [new MockProvider()], storageDir: storage, now: () => new Date("2026-12-23T12:00:00Z") });
  for (const who of ["page", "hand", "race", "fix", "stranger"]) {
    const a = await seedAccount(db, "GB", `${who}@example.test`, PASSWORD);
    token[who] = (await call("POST", "/sessions", "", { email: a.email, password: PASSWORD })).body.token;
    if (who === "page") { await seedAccount(db, "GB", "books@example.test", PASSWORD, "viewer", a.scope.tenantId); token.books = (await call("POST", "/sessions", "", { email: "books@example.test", password: PASSWORD })).body.token; }
  }
});
after(async () => { await server.close(); await db.close(); await rm(storage, { recursive: true, force: true }); });

const typed = (over: object = {}) => ({ date: "2026-10-01", description: "Retainer", direction: "in", amount: "500.00", currency: "GBP", ...over });
const receipts = async (who: string) => (await call("GET", "/set-aside", who)).body.receipts;
const count = async (who: string) => (await call("GET", "/entries", who)).body.entries.length;
/** Puts a small statement in and reads it. */
async function page(who: string, name: string, rows: string[]) {
  const { documentId } = (await call("POST", "/documents", who, Buffer.from(`Date,Description,Amount,Currency\n${rows.join("\n")}\n`), { "x-file-name": name })).body;
  const { extractionId } = (await call("POST", `/documents/${documentId}/extract`, who)).body;
  const { lines } = (await call("GET", `/documents/${documentId}`, who)).body.reading;
  return { documentId, lock: (i: number, more: object = {}) => { const { date, description, direction, amount, currency } = lines[i]; return call("POST", `/extractions/${extractionId}/lines/${i}/lock`, who, { date, description, direction, amount, currency, ...more }); } };
}

test("a line that repeats an entry is refused with what it may repeat, and each answer does what it says", async () => {
  const first = (await call("POST", "/entries", "page", typed())).body.entryId;
  const p = await page("page", "november.csv", ["2026-11-15,Retainer paid,500.00,GBP", "2026-11-14,Another client,500.00,GBP", "2026-11-17,Third,20.00,GBP"]);
  const r = await p.lock(0);
  assert.deepEqual([r.status, r.body.error.code], [409, "SAME_PAYMENT"]); assert.match(r.body.error.message, /Open the web app/);
  assert.deepEqual(r.body.entries, [{ entryId: first, date: "2026-10-01", description: "Retainer", direction: "in", amount: { amount: "500.00", currency: "GBP" }, home: { amount: "500.00", currency: "GBP" }, page: null }]);
  assert.equal(await receipts("page"), "500.00", "nothing was added");

  assert.equal((await p.lock(0, { sameAs: first, notSameAs: [first] })).status, 400);
  assert.equal((await p.lock(0, { sameAs: randomUUID() })).body.error.code, "SAME_PAYMENT");
  assert.equal((await p.lock(2, { sameAs: first })).status, 404, "a line that looks like nothing is not closed as a repeat");
  for (const answer of [{ sameAs: first }, { notSameAs: [first] }]) assert.equal((await call("POST", "/entries", "books", typed(answer))).body.error.code, "READ_ONLY");

  const same = await p.lock(0, { sameAs: first });
  assert.deepEqual([same.status, same.body], [201, { entryId: first, repeats: true }]);
  assert.deepEqual([await receipts("page"), await count("page")], ["500.00", 1]);
  assert.equal((await p.lock(0)).body.error.code, "ALREADY_DONE"); assert.equal((await p.lock(0, { sameAs: first })).body.error.code, "ALREADY_DONE");
  const shown = (await call("GET", `/documents/${p.documentId}`, "page")).body.reading.lines;
  assert.deepEqual(shown.map((l: any) => [l.entryId, l.repeats]), [[first, true], [null, undefined], [null, undefined]]);
  assert.deepEqual((await call("GET", "/overview", "page")).body.waiting.lines.map((l: any) => l.line), [1, 2]);
  assert.equal((await call("POST", `/documents/${p.documentId}/extract`, "page")).body.error.code, "PAGE_SETTLED", "a closed line settles its page");

  assert.equal((await p.lock(1, { notSameAs: [randomUUID()] })).body.error.code, "SAME_PAYMENT", "an answer about something else is no answer");
  const another = await p.lock(1, { notSameAs: [first] });
  assert.equal(another.status, 201); assert.equal(await receipts("page"), "1000.00");
  const kept = (await call("GET", `/entries/${another.body.entryId}`, "books")).body;
  assert.deepEqual([kept.notSameAs, kept.confirmedBy], [[first], "Synthetic Person"]); assert.ok(kept.lockedAt);
  assert.equal((await call("GET", `/entries/${first}`, "page")).body.notSameAs, undefined);
  const steps = (await call("GET", "/audit", "page")).body.events.filter((e: any) => e.action.startsWith("payment.")).map((e: any) => [e.action, e.subjectId, e.by, e.detail]);
  assert.deepEqual(steps, [["payment.another", another.body.entryId, "Synthetic Person", { entries: [first] }], ["payment.same", first, "Synthetic Person", {}]]);
  assert.equal((await call("GET", "/audit/check", "page")).body.intact, true);
});
test("two equal lines on one page are not asked about, and the same rule holds for entries by hand", async () => {
  const p = await page("hand", "two.csv", ["2026-05-01,Lesson,30.00,GBP", "2026-05-01,Lesson,30.00,GBP"]);
  assert.deepEqual([(await p.lock(0)).status, (await p.lock(1)).status], [201, 201]);
  const key = randomUUID(), one = await call("POST", "/entries", "hand", typed({ key }));
  assert.equal((await call("POST", "/entries", "hand", typed({ key }))).body.error.code, "ALREADY_DONE", "sent again after a lost answer, it is not a repeat of itself");
  assert.equal((await call("POST", "/entries", "hand", typed({ date: "2026-10-04" }))).body.error.code, "SAME_PAYMENT", "3 days");
  assert.equal((await call("POST", "/entries", "hand", typed({ date: "2026-10-05" }))).status, 201, "4 days on one kind of page");
  const again = randomUUID(), said = typed({ key: again, date: "2026-09-30", sameAs: one.body.entryId });
  assert.equal((await call("POST", "/entries", "hand", said)).body.repeats, true); assert.equal((await call("POST", "/entries", "hand", said)).body.error.code, "ALREADY_DONE");
  assert.equal(await count("hand"), 4);
  await call("POST", `/entries/${one.body.entryId}/void`, "hand", { reason: "not mine" });
  assert.equal((await call("POST", "/entries", "hand", typed({ date: "2026-09-29" }))).status, 201, "an entry that no longer counts is not asked about");
  assert.equal((await call("POST", "/entries", "stranger", typed())).status, 201, "nor is one of another workspace");
});
test("two locks at the same moment cannot pass each other, whichever way they come in", async () => {
  for (let i = 0; i < 6; i++) {
    const amount = `${700 + i}.00`, p = await page("race", `race${i}.csv`, [`2026-07-01,Race,${amount},GBP`]);
    const all = await Promise.all([p.lock(0), call("POST", "/entries", "race", typed({ date: "2026-07-02", amount })), call("POST", "/entries", "race", typed({ date: "2026-07-01", amount }))]);
    assert.deepEqual(all.map((r) => r.status).sort(), [201, 409, 409]);
    assert.ok(all.filter((r) => r.status === 409).every((r) => r.body.error.code === "SAME_PAYMENT" && r.body.entries.length === 1));
  }
  assert.equal(await count("race"), 6);
});
test("a correction is checked like a lock, does not repeat itself, and keeps the answers given before", async () => {
  const correct = (id: string, body: object) => call("POST", `/entries/${id}/correct`, "fix", body);
  let a = (await call("POST", "/entries", "fix", typed())).body.entryId;
  for (const change of [{ description: "Retainer, October" }, { direction: "out" }, { amount: "510.00" }, { date: "2026-10-02" }, { currency: "USD", rate: { rate: "0.8", source: "Sample bank", asOf: "2026-10-02" } }, { rate: { rate: "0.81", source: "Another bank", asOf: "2026-10-02", reason: "Paid there" } }]) {
    const r = await correct(a, change); assert.equal(r.status, 201, JSON.stringify(change)); a = r.body.entryId;
  }
  const now = (await call("GET", `/entries/${a}`, "fix")).body;
  assert.deepEqual([now.date, now.description, now.direction, now.amount, now.fx.rate, now.fx.source, now.fx.reason], ["2026-10-02", "Retainer, October", "out", { amount: "510.00", currency: "USD" }, "0.81", "Another bank", "Paid there"]);

  const b = (await call("POST", "/entries", "fix", typed({ amount: "60.00" }))).body.entryId, c = (await call("POST", "/entries", "fix", typed({ amount: "61.00" }))).body.entryId;
  const refused = await correct(c, { amount: "60.00" });
  assert.deepEqual([refused.status, refused.body.error.code, refused.body.entries.map((e: any) => e.entryId)], [409, "SAME_PAYMENT", [b]]);
  assert.equal((await correct(c, { notSameAs: [b] })).status, 400, "an answer alone corrects nothing"); assert.equal((await correct(c, { amount: "60.00", sameAs: b })).status, 400);
  const c2 = (await correct(c, { amount: "60.00", notSameAs: [b] })).body.entryId;
  const c3 = await correct(c2, { description: "Second client" }), b2 = await correct(b, { description: "First client" });
  assert.deepEqual([c3.status, b2.status], [201, 201], "what was said about the two holds for both");
  assert.equal((await correct(b2.body.entryId, { description: "First client again" })).status, 201);

  const moved = (await call("POST", "/entries", "fix", typed({ amount: "9.00", date: "2026-04-05" }))).body.entryId, year = async (y: number) => (await call("GET", `/set-aside?taxYear=${y}`, "fix")).body.entries;
  const before = [await year(2025), await year(2026)]; await correct(moved, { date: "2026-04-06" });
  assert.deepEqual([await year(2025), await year(2026)], [before[0] - 1, before[1] + 1], "the tax year follows the date");
});
