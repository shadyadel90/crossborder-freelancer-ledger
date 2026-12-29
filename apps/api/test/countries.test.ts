import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import { DISCLAIMER } from "@ledger/domain";
import { COUNTRIES, COUNTRY_CODES } from "@ledger/domain/countries";
import { CURRENT, readRules, ruleCounts } from "@ledger/domain/rules";
import { buildServer } from "../src/server.ts";
import { seedAccount } from "../src/seed.ts";

const PASSWORD = "synthetic pass phrase";
let db: Awaited<ReturnType<typeof createTestDatabase>>, server: ReturnType<typeof buildServer>, n = 0;
before(async () => { db = await createTestDatabase("countries"); server = buildServer({ app: db.app, extractor: db.extractor, providers: [new MockProvider()], storageDir: "/nonexistent", now: () => new Date("2026-12-23T12:00:00Z") }); });
beforeEach(() => db.owner.query("DELETE FROM sign_in_attempts"));
after(async () => { await server.close(); await db.close(); });

type Call = (method: "GET" | "POST", url: string, payload?: object) => Promise<{ status: number; body: any }>;
const as = (token: string): Call => async (method, url, payload) => { const r = await server.inject({ method, url, ...(payload ? { payload } : {}), headers: { authorization: `Bearer ${token}` } }); return { status: r.statusCode, body: r.json() }; };
async function signUp(country: string): Promise<Call> {
  const r = await server.inject({ method: "POST", url: "/v1/accounts", remoteAddress: `192.0.2.${++n}`, payload: { email: `c${++n}@example.test`, password: PASSWORD, name: "Synthetic Person", country } });
  assert.equal(r.statusCode, 201, `${country}: ${r.body}`);
  return as(r.json().token);
}
const entry = (amount: string, currency: string, direction = "in", date = "2026-10-01") => ({ date, description: "Retainer", direction, amount, currency });

test("the list of countries needs no session and may be kept", async () => {
  const r = await server.inject({ url: "/v1/countries" }), { countries } = r.json();
  assert.deepEqual([r.statusCode, r.headers["cache-control"]], [200, "public, max-age=3600"]);
  assert.equal(countries.length, COUNTRY_CODES.length);
  assert.deepEqual(countries.find((c: any) => c.code === "GB"), { code: "GB", currency: "GBP", level: "official" });
  const levels = { official: 0, estimate: 0, basic: 0 } as Record<string, number>;
  for (const c of countries) levels[c.level]! += 1;
  assert.deepEqual(levels, ruleCounts());
});
/** Two of each storage region, both decimals beside the usual two, and places with a code of their own. */
const SAMPLE = [["FR", "100.00"], ["JP", "100"], ["BH", "100.000"], ["TN", "100.000"], ["BR", "100.00"], ["CL", "100"], ["NG", "100.00"], ["PK", "100.00"], ["VN", "100"], ["BG", "100.00"], ["XK", "100.00"], ["PF", "100"]] as const;
test("a person in any country signs up, keeps a ledger in any currency, and is told there is no figure", async () => {
  for (const [country, amount] of SAMPLE) {
    const call = await signUp(country), home = COUNTRIES[country]!.currency, me = (await call("GET", "/v1/me")).body;
    assert.deepEqual([me.country, me.homeCurrency, me.region], [country, home, COUNTRIES[country]!.region]);
    assert.equal((await call("POST", "/v1/entries", entry(amount, home))).status, 201, country);
    const other = home === "MNT" ? "UZS" : "MNT", rated = { ...entry("5.00", other), rate: { rate: "2", source: "Bank", asOf: "2026-10-01" } };
    const p = (await call("POST", "/v1/preview", rated)).body;
    assert.deepEqual([p.figure, p.why, Number(p.change.amount), p.level], [false, "NO_RULES", 0, "basic"], country);
    assert.equal((await call("POST", "/v1/entries", rated)).status, 201, country);
    assert.deepEqual((await call("GET", "/v1/me")).body.currencies, [home, other]);
    const s = (await call("GET", "/v1/set-aside")).body;
    assert.deepEqual([s.figure, s.why, s.level, s.scheme, s.schemes, s.buckets, s.taxYear, s.was], [false, "NO_RULES", "basic", null, [], [], 2026, null], country);
    assert.match(s.setAside, /^0(\.0+)?$/, "an older phone app reads a number here");
    assert.equal(s.yours, s.profit);
    assert.deepEqual((await call("GET", "/v1/overview")).body.setAside, s);
    assert.deepEqual((await call("GET", "/v1/deadlines")).body.deadlines, [], "no date is guessed");
    assert.ok(!(await call("GET", "/v1/audit")).body.events.some((e: any) => e.action === "rules.used"));
  }
});
test("a percentage of your own gives a figure in a country without rules, and taking it off takes the figure away", async () => {
  const call = await signUp("FR");
  await call("POST", "/v1/entries", entry("1000.00", "EUR")); await call("POST", "/v1/entries", entry("200.00", "EUR", "out"));
  const own = await call("POST", "/v1/tax-choice", { taxYear: 2026, percent: "22.5" });
  assert.deepEqual([own.status, own.body.figure, own.body.setAside, own.body.yours, own.body.own], [201, true, "180.00", "620.00", 2250]); // 800 at 22.5 percent
  assert.deepEqual((await call("GET", "/v1/set-aside")).body, own.body);
  assert.deepEqual((await call("POST", "/v1/preview", entry("100.00", "EUR"))).body.change, { amount: "22.50", currency: "EUR" });
  assert.equal((await call("GET", "/v1/set-aside?taxYear=2025")).body.figure, false, "it is for one tax year");
  for (const percent of ["101", "100.01", "-1", "1.234", "ten", " "]) assert.equal((await call("POST", "/v1/tax-choice", { taxYear: 2026, percent })).body.error.code, "BAD_PERCENT", percent);
  assert.equal((await call("POST", "/v1/tax-choice", { taxYear: 2026, scheme: "normal" })).body.error.code, "UNKNOWN_SCHEME");
  const off = (await call("POST", "/v1/tax-choice", { taxYear: 2026 })).body;
  assert.deepEqual([off.figure, off.own], [false, null]);
  assert.equal((await call("GET", "/v1/audit")).body.events.filter((e: any) => e.action === "tax.chosen").length, 2);
});
test("a way of counting is chosen for a tax year, and one that is closed at this income says so", async () => {
  const call = await signUp("EG");
  await call("POST", "/v1/entries", entry("600000.00", "EGP"));
  const first = (await call("GET", "/v1/set-aside")).body;
  // 15,000 at 10%, 15,000 at 15%, 130,000 at 20%, 200,000 at 22.5%, 200,000 at 25%.
  assert.deepEqual([first.setAside, first.scheme, first.schemes.map((s: any) => s.id)], ["124750.00", "normal", ["normal", "simplified"]]);
  const chosen = (await call("POST", "/v1/tax-choice", { taxYear: 2026, scheme: "simplified" })).body;
  assert.deepEqual([chosen.setAside, chosen.scheme, chosen.buckets[0].labelKey, chosen.buckets[0].bands[0].basisPoints], ["3000.00", "simplified", "bucket.eg.income", 50]); // 0.5 percent of receipts
  const over = (await call("POST", "/v1/preview", entry("20000000.00", "EGP"))).body;
  assert.deepEqual([over.figure, over.why, over.change.amount, over.setAside.amount], [false, "CLOSED", "0.00", "0.00"]);
  await call("POST", "/v1/entries", entry("20000000.00", "EGP"));
  const closed = (await call("GET", "/v1/set-aside")).body;
  assert.deepEqual([closed.figure, closed.why, closed.setAside, closed.buckets], [false, "CLOSED", "0.00", []]);
  assert.equal((await call("POST", "/v1/tax-choice", { taxYear: 2026, scheme: "simplified", percent: "10" })).status, 400);
});
test("Germany has a figure with both taxes, and Saudi Arabia lets the person choose between two systems", async () => {
  const de = await signUp("DE");
  await de("POST", "/v1/entries", entry("80204.00", "EUR"));
  const s = (await de("GET", "/v1/set-aside")).body;
  assert.deepEqual([s.figure, s.level, s.setAside, s.buckets.map((b: any) => [b.id, b.amount])], [true, "estimate", "22811.80", [["income-tax", "22550.00"], ["solidarity-surcharge", "261.80"]]]);
  assert.ok((await de("GET", "/v1/deadlines")).body.deadlines.some((d: any) => d.id === "annual-return" && d.date === "2027-07-31"));
  const sa = await signUp("SA");
  await sa("POST", "/v1/entries", entry("100000.00", "SAR"));
  // Which one applies depends on who the person is, so nothing is taken for granted.
  const before = (await sa("GET", "/v1/set-aside")).body;
  assert.deepEqual([before.figure, before.why, before.scheme, before.buckets, before.schemes.length], [false, "CHOOSE", null, [], 2]);
  assert.equal((await sa("POST", "/v1/tax-choice", { taxYear: 2026, scheme: "income-tax" })).body.setAside, "20000.00");
  assert.equal((await sa("POST", "/v1/tax-choice", { taxYear: 2026, scheme: "zakat" })).body.setAside, "687.50");
});
test("only the owner chooses, and the accountant sees what was chosen", async () => {
  const a = await seedAccount(db, "FR", "owner@example.test", PASSWORD);
  await seedAccount(db, "FR", "books@example.test", PASSWORD, "viewer", a.scope.tenantId);
  const open = async (email: string) => as((await server.inject({ method: "POST", url: "/v1/sessions", payload: { email, password: PASSWORD } })).json().token);
  const owner = await open("owner@example.test"), books = await open("books@example.test");
  assert.equal((await books("POST", "/v1/tax-choice", { taxYear: 2026, percent: "10" })).body.error.code, "READ_ONLY");
  await owner("POST", "/v1/tax-choice", { taxYear: 2026, percent: "10" });
  assert.equal((await books("GET", "/v1/set-aside")).body.own, 1000);
});
test("the rules arrive as the file has them, with whose year they are", async () => {
  const gb = await signUp("GB"), now = (await gb("GET", "/v1/rules")).body, next = (await gb("GET", "/v1/rules?taxYear=2028")).body;
  assert.deepEqual([now.taxYear, now.borrowed, now.level, now.disclaimer], [2026, false, "official", DISCLAIMER]);
  assert.deepEqual([next.taxYear, next.askedYear, next.borrowed], [2026, 2028, true]);
  const { askedYear, borrowed, disclaimer, signed, ...file } = now;
  assert.equal(signed, null, "nobody signed it, and the file itself cannot say so");
  assert.deepEqual(readRules(file), CURRENT.find((r) => r.country === "GB"));
  assert.deepEqual([(await gb("GET", "/v1/set-aside?taxYear=2028")).body.borrowed, (await gb("GET", "/v1/set-aside")).body.borrowed], [2026, null]);
  const fr = (await (await signUp("FR"))("GET", "/v1/rules")).body;
  assert.deepEqual([fr.level, fr.schemes, fr.deadlines, fr.currency], ["basic", [], [], "EUR"]);
  assert.equal((await server.inject({ url: "/v1/rules" })).statusCode, 401);
});
test("a year that was last worked out with another version says so until the next entry", async () => {
  const a = await seedAccount(db, "GB", "was@example.test", PASSWORD), call = as((await server.inject({ method: "POST", url: "/v1/sessions", payload: { email: "was@example.test", password: PASSWORD } })).json().token);
  await db.owner.query("SELECT set_config('app.tenant_id',$1,false), set_config('app.region_id',$2,false), set_config('app.country_code','GB',false), set_config('app.actor_kind','system',false), app.note_rules('gb-demo 1')", [a.scope.tenantId, a.scope.regionId]);
  assert.deepEqual((await call("GET", "/v1/set-aside")).body.was, { version: "gb-demo 1", setAside: null });
  await call("POST", "/v1/entries", entry("100.00", "GBP"));
  assert.equal((await call("GET", "/v1/set-aside")).body.was, null);
});
test("dates carry both languages, and an older source is marked", async () => {
  const eg = (await (await signUp("EG"))("GET", "/v1/deadlines")).body, gb = (await (await signUp("GB"))("GET", "/v1/deadlines")).body;
  assert.deepEqual([eg.deadlines[0].confidence, eg.taxYearStart, gb.taxYearStart], ["unconfirmed", { month: 1, day: 1 }, { month: 4, day: 6 }]);
  for (const d of [...eg.deadlines, ...gb.deadlines]) { assert.ok(d.name.en && d.name.ar && d.when.ar && d.reminders.length, d.id); assert.equal(d.appliesWhen, d.when.en); assert.notEqual(d.labelKey, "cal.title"); }
});
