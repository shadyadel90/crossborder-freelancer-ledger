import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase, openDatabase } from "@ledger/db";
import { CURRENCIES } from "@ledger/domain";
import { BadFeed, TREASURY_NAMES, getFeed, readEcb, readTreasury } from "../src/rate-feeds.ts";
import { ratesOn, readRates } from "../src/rates.ts";
import { seedAccount } from "../src/seed.ts";
import { buildServer } from "../src/server.ts";

// Both files are samples, written by hand in the shape of the real ones, with invented rates.
const read = (name: string) => readFileSync(new URL(`samples/${name}`, import.meta.url), "utf8"), XML = read("ecb-sample.xml"), JSON_ = read("treasury-sample.json");
const TODAY = "2026-12-23", clock = () => new Date(`${TODAY}T18:00:00Z`), bad = (work: () => unknown, why: RegExp) => assert.throws(work, (e: Error) => e instanceof BadFeed && why.test(e.message), String(why));
let db: Awaited<ReturnType<typeof createTestDatabase>>, second: Awaited<ReturnType<typeof openDatabase>>, server: ReturnType<typeof buildServer>, token = "";
const outside = globalThis.fetch;
before(async () => {
  globalThis.fetch = () => { throw new Error("a test called out"); };
  db = await createTestDatabase("rates"); second = await openDatabase(db.name);
  server = buildServer({ app: db.app, extractor: db.extractor, admin: db.admin, providers: [new MockProvider()], storageDir: "/nowhere", now: clock });
  await seedAccount(db, "EG", "rates@example.test", "synthetic pass phrase");
  token = (await server.inject({ method: "POST", url: "/v1/sessions", payload: { email: "rates@example.test", password: "synthetic pass phrase" } })).json().token;
});
after(async () => { globalThis.fetch = outside; await server.close(); await second.close(); await db.close(); });
const answers = (xml = XML, json = JSON_) => { const asked: string[] = []; return { asked, get: async (url: string) => { asked.push(url); return url.includes("ecb.europa.eu") ? xml : json; } }; };
const again = () => db.owner.query("UPDATE rate_reads SET next_at = now()"), stored = async () => (await db.owner.query("SELECT count(*)::int AS n FROM published_rates")).rows[0].n as number;
const ask = async (from: string, to: string, day: string, t = token) => { const r = await server.inject({ method: "GET", url: `/v1/rates?from=${from}&to=${to}&day=${day}`, headers: { authorization: `Bearer ${t}` } }); return { status: r.statusCode, body: r.json() }; };

test("the bank's file is read with either kind of quote, and an unknown currency is counted and left out", () => {
  const { rows, skipped } = readEcb(XML, TODAY);
  assert.equal(skipped, 1); assert.equal(rows.length, 5); assert.deepEqual(rows[0], { source: "ecb", quote: "USD", day: "2026-12-22", rate: "1.2500" }); assert.equal(rows[4]!.day, "2026-12-21");
});
test("a file of the bank that is broken, odd or from the future is refused whole", () => {
  for (const rate of ["0", "-1", "1e3", "1,25", "", "NaN", " 1", "1.12345678901", "9999999999"]) bad(() => readEcb(XML.replace("1.2500", rate), TODAY), /plain decimal/);
  bad(() => readEcb(XML.slice(0, -20), TODAY), /not the file/); bad(() => readEcb("<html></html>", TODAY), /not the file/); bad(() => readEcb("", TODAY), /not the file/);
  bad(() => readEcb(XML.replace("<Cube>", '<!ENTITY x "y"><Cube>'), TODAY), /not the file/); bad(() => readEcb(XML.replace("currency='JPY'", "currency='USD'"), TODAY), /twice/);
  bad(() => readEcb(XML.replace("<Cube currency='JPY' rate='160.00'/>", "<b>x</b>"), TODAY), /not known/); bad(() => readEcb(XML.replace("time='2026-12-22'", "time='2026-02-30'"), TODAY), /day/); bad(() => readEcb(XML, "2026-12-20"), /day/);
  bad(() => readEcb(XML.replace("<Cube time='2026-12-22'>", ""), TODAY), /order/); bad(() => readEcb(XML.replace(/<Cube time[^]*<\/Cube>\s*<\/Cube>/, "</Cube>"), TODAY), /no rates/);
});
test("the Treasury's list: names by a table, one currency of many countries, a second line inside a quarter", () => {
  const { rows, skipped } = readTreasury(JSON_, TODAY), of = (q: string) => rows.filter((r) => r.quote === q).map((r) => [r.day, r.rate]);
  assert.deepEqual(of("XOF"), [["2026-09-30", "570.5"]]); assert.deepEqual(of("XAF"), [], "two figures for one currency"); assert.deepEqual(of("BRL"), [["2026-09-30", "5.0"], ["2026-12-15", "6.0"]]);
  assert.equal(skipped, 2, "Cuba, and the currency with two figures"); assert.ok(Object.values(TREASURY_NAMES).every((c) => CURRENCIES.includes(c))); assert.ok(!Object.values(TREASURY_NAMES).some((c) => ["USD", "CUP", "SYP"].includes(c)));
});
test("a list of the Treasury that is broken or not whole is refused", () => {
  bad(() => readTreasury("{", TODAY), /not JSON/); bad(() => readTreasury("null", TODAY), /no rates/); bad(() => readTreasury('{"data":[]}', TODAY), /no rates/); bad(() => readTreasury(JSON_.replace('"total-count": 9', '"total-count": 10'), TODAY), /whole/);
  for (const rate of ['"0"', '"null"', "50", '"-5"', '"5e1"']) bad(() => readTreasury(JSON_.replace('"50.0"', rate), TODAY), /rate/);
  bad(() => readTreasury(JSON_.replace('"effective_date": "2026-09-30"', '"effective_date": "2030-01-01"'), TODAY), /day/); bad(() => readTreasury(JSON_.replace('"Egypt-Pound"', "null"), TODAY), /name/);
});
test("only two addresses are asked, over https, without a redirect, up to a size", async () => {
  const at = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", none = (async () => { throw new Error("asked"); }) as typeof fetch;
  for (const url of ["http://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml", "https://www.ecb.europa.eu.example.test/stats/eurofxref/", "https://example.test/", "file:///etc/passwd"]) await assert.rejects(getFeed(url, none), /not allowed/);
  let how: RequestInit | undefined; const say = (answer: Response) => (async (_: unknown, init?: RequestInit) => { how = init; return answer; }) as typeof fetch;
  assert.equal(await getFeed(at, say(new Response("ok"))), "ok"); assert.equal(how!.redirect, "error"); assert.ok(how!.signal);
  await assert.rejects(getFeed(at, say(new Response("x".repeat(11))), 10), /too large/); await assert.rejects(getFeed(at, say(new Response("secret words", { status: 500 }))), (e: Error) => e.message === "status 500"); await assert.rejects(getFeed(at, none), (e: Error) => e.message === "no answer");
});
test("the setting is on, off or a mistake", () => {
  assert.deepEqual([ratesOn({}), ratesOn({ LEDGER_RATES: "on" }), ratesOn({ LEDGER_RATES: "off" })], [true, true, false]); assert.throws(() => ratesOn({ LEDGER_RATES: "no" }), /on or off/);
});
test("a broken feed changes nothing, is told without its words, and is not asked again at once", async () => {
  const a = answers("<secret/>", '{"secret":1}'), said = await readRates(db.keeper, a.get, clock);
  assert.deepEqual(said.map((s) => [s.source, s.added, typeof s.failed]), [["ecb", 0, "string"], ["treasury", 0, "string"]]); assert.doesNotMatch(JSON.stringify(said), /secret/); assert.equal(await stored(), 0);
  assert.deepEqual(await readRates(db.keeper, a.get, clock), [], "a server that starts again waits"); assert.equal(a.asked.length, 2);
  assert.deepEqual((await db.owner.query("SELECT DISTINCT round(extract(epoch FROM next_at - now()) / 3600)::int AS h FROM rate_reads")).rows, [{ h: 6 }]);
});
test("one server of two asks, the first time for the past too, and the same figure twice is no error", async () => {
  await again(); const a = answers(), both = await Promise.all([readRates(db.keeper, a.get, clock), readRates(second.keeper, a.get, clock)]);
  assert.equal(a.asked.length, 2, a.asked.join()); assert.ok(a.asked.some((u) => u.endsWith("eurofxref-hist-90d.xml"))); assert.equal(both.flat().reduce((n, r) => n + r.added, 0), await stored()); const n = await stored(); assert.equal(n, 10);
  await again(); const b = answers(), said = await readRates(db.keeper, b.get, () => new Date()); assert.deepEqual(said.map((s) => [s.added, s.failed]), [[0, undefined], [0, undefined]]); assert.equal(await stored(), n); assert.ok(b.asked[0]!.endsWith("eurofxref-daily.xml"));
  const next = (await db.owner.query("SELECT DISTINCT extract(hour FROM next_at AT TIME ZONE 'UTC')::int AS h, next_at > now() AND next_at <= now() + interval '1 day' AS soon FROM rate_reads")).rows; assert.deepEqual(next, [{ h: 16, soon: true }]);
});
test("only the job writes, nobody changes a row, and a bad row takes the whole list with it", async () => {
  const add = (rows: object[], source = "ecb") => db.keeper.query("SELECT app.rates_add($1, $2::jsonb)", [source, JSON.stringify(rows)]), n = await stored();
  for (const pool of [db.app, db.extractor, db.admin, db.keeper]) await assert.rejects(pool.query("INSERT INTO published_rates (source, base, quote, day, rate) VALUES ('ecb','EUR','USD','2026-12-22',9)"), /permission denied/);
  for (const pool of [db.app, db.extractor, db.admin]) { await assert.rejects(pool.query("SELECT app.rates_add('ecb', '[]')"), /permission denied/); await assert.rejects(pool.query("SELECT app.rates_take('ecb')"), /permission denied/); }
  for (const sql of ["UPDATE published_rates SET rate = 1", "DELETE FROM published_rates", "TRUNCATE published_rates"]) await assert.rejects(db.owner.query(sql), /APPEND_ONLY/);
  const good = { quote: "USD", day: "2026-12-20", rate: "1.1" };
  for (const row of [{ quote: "QQQ" }, { rate: "0" }, { rate: "-1" }, { rate: "1.12345678901" }, { rate: "NaN" }, { rate: "1000000000" }, { quote: "EUR" }, { rate: null }]) await assert.rejects(add([good, { ...good, day: "2026-12-19", ...row }]), Error, JSON.stringify(row));
  await assert.rejects(add([good], "other"), /unknown source/); assert.equal(await stored(), n);
});
test("the offer: exact, with its source and day, through a third currency, quarterly, or a reason", async () => {
  assert.deepEqual(await ask("USD", "GBP", "2026-12-23"), { status: 200, body: { offer: { rate: "0.64", source: "ecb", name: "European Central Bank", day: "2026-12-22", quarterly: false, through: "EUR" }, reason: null } });
  assert.deepEqual((await ask("USD", "EGP", "2026-12-23")).body.offer, { rate: "50", source: "treasury", name: "US Treasury", day: "2026-09-30", quarterly: true, through: null });
  assert.equal((await ask("EUR", "JPY", "2026-12-21")).body.offer.rate, "150", "not the one of the day after"); assert.equal((await ask("KWD", "BRL", "2026-12-14")).body.offer.rate, "16.6666666667");
  assert.deepEqual((await ask("EUR", "USD", "2026-12-20")).body, { offer: null, reason: "NO_RATE" }); assert.equal((await ask("EGP", "EGP", "2026-12-20")).body.reason, "SAME_CURRENCY"); assert.equal((await ask("USD", "PLN", "2026-12-20")).body.reason, "NO_RATE");
  assert.deepEqual([(await ask("QQQ", "USD", "2026-12-20")).body.error.code, (await ask("EUR", "USD", "2026-02-30")).body.error.code, (await ask("EUR", "USD", "2027-01-05")).body.error.code], ["BAD_CURRENCY", "BAD_DATE", "FUTURE_DATE"]);
  assert.equal((await ask("EUR", "usd", "2026-12-20")).status, 400); assert.equal((await ask("EUR", "USD", "2026-12-20", "x")).status, 401);
});
test("a figure the source put right is a new row and the one that counts, and an entry takes what was offered", async () => {
  await db.keeper.query("SELECT app.rates_add('treasury', $1::jsonb)", [JSON.stringify([{ quote: "EGP", day: "2026-09-30", rate: "50.5" }])]);
  const { offer } = (await ask("USD", "EGP", "2026-12-23")).body; assert.equal(offer.rate, "50.5");
  const r = await server.inject({ method: "POST", url: "/v1/entries", headers: { authorization: `Bearer ${token}` }, payload: { date: "2026-12-23", description: "Retainer", direction: "in", amount: "100", currency: "USD", rate: { rate: offer.rate, source: offer.name, asOf: offer.day } } });
  assert.equal(r.statusCode, 201, r.body); assert.equal(r.json().home.amount, "5050.00");
  assert.deepEqual((await db.admin.query("SELECT source, day FROM app.rates_newest()")).rows, [{ source: "ecb", day: "2026-12-22" }, { source: "treasury", day: "2026-12-15" }]);
});
