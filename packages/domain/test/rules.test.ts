import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { CURRENT, KEPT, readRules, ruleCounts, rulesFor, workOut } from "@ledger/domain/rules";
import type { Rules } from "@ledger/domain/rules";
import { DISCLAIMER, money, parseDecimal, sum, toDecimal, zero } from "../src/index.ts";
import { random } from "./random.ts";

const folder = new URL("../rules/", import.meta.url);
type Json = any; // The tests break files on purpose, so no type can hold them.
const egypt = (): Json => JSON.parse(readFileSync(new URL("EG-2026.json", folder), "utf8"));

/** An invented country with one bucket. No number in it is from any law. */
const invented = (...buckets: Json[]): Json => ({
  country: "ZZ", taxYear: 2026, version: "2026.1", level: "official", currency: "EUR", timeZone: "UTC", taxYearStart: { month: 1, day: 1 },
  schemes: [{ id: "s", name: { en: "S", ar: "س" }, when: null, buckets: buckets.map((b, i) => ({ id: `b${i}`, kind: "income", name: { en: "B", ar: "ب" }, base: "profit", cite: [0], ...b })) }],
  notCounted: [{ en: "x", ar: "س" }], deadlines: [], suggestions: [], open: [],
  sources: [{ title: "t", publisher: "p", official: true, taxYear: 2026, url: "https://example.org/", checkedOn: "2026-12-27", supports: "s" }],
  examples: [{ scheme: "s", receipts: "0", expenses: "0", expect: Object.fromEntries(buckets.map((_, i) => [`b${i}`, "0"])) }],
});
const rate = (percent: string) => [{ bands: [[0, percent]] }];
const parts = (json: Json, receipts: string, expenses = "0") =>
  workOut(readRules(json), "s", parseDecimal(receipts, "EUR"), parseDecimal(expenses, "EUR")).buckets.map((b) => toDecimal(b.amount));

test("every worked example, by hand", () => {
  // Egypt 2026, normal. Up to 600,000 the bands under 400,000 give
  //   15,000 at 10% + 15,000 at 15% + 130,000 at 20% + 200,000 at 22.5% = 1,500 + 2,250 + 26,000 + 45,000 = 74,750.
  //   60,000 (100,000 less 40,000): 1,500 + 5,000 at 15% = 2,250.
  //   600,000: 74,750 + 200,000 at 25% = 124,750.
  // To 700,000 the zero band goes: 55,000 at 10% + 2,250 + 26,000 + 45,000 = 78,750.
  //   600,001: 78,750 + 200,001 at 25% = 128,750.25.   650,000: 78,750 + 62,500 = 141,250.
  // To 800,000: 70,000 at 15% + 26,000 + 45,000 = 81,500.   750,000: 81,500 + 87,500 = 169,000.
  // To 900,000: 200,000 at 20% + 45,000 = 85,000.   850,000: 85,000 + 112,500 = 197,500.
  // To 1,200,000: 400,000 at 22.5% = 90,000.   1,000,000: 90,000 + 150,000 = 240,000.
  // Above: 1,200,000 at 25% = 300,000.   1,500,000: 300,000 + 300,000 at 27.5% = 382,500.
  // Simplified, on everything received:
  //   499,999 at 0.4% = 1,999.996, so 2,000.00.   500,000 at 0.5% = 2,500, whatever the expenses.
  //   2,000,000 at 0.75% = 15,000.   3,000,000 at 1% = 30,000.   9,999,999 at 1% = 99,999.99.
  //   10,000,000 at 1.5% = 150,000.   20,000,000 at 1.5% = 300,000.
  let ran = 0;
  for (const rules of [...CURRENT, ...KEPT]) for (const e of rules.examples) {
    const r = workOut(rules, e.scheme, parseDecimal(e.receipts, rules.currency), parseDecimal(e.expenses, rules.currency));
    for (const b of r.buckets) assert.equal(b.amount.minor, parseDecimal(e.expect[b.bucketId]!, rules.currency).minor, `${rules.country} ${e.scheme} ${e.receipts} ${b.bucketId}`);
    ran += 1;
  }
  assert.ok(ran >= 15);
});

test("Egypt: a level, a disclaimer, two names and lines for the screen", () => {
  const { rules } = rulesFor("EG", 2026)!;
  assert.equal(rules.level, "estimate"); // Social insurance is left out.
  assert.equal(rules.disclaimer, DISCLAIMER);
  const r = workOut(rules, "normal", parseDecimal("100000", "EGP"), parseDecimal("40000", "EGP")), b = r.buckets[0]!;
  assert.deepEqual([r.packId, r.packVersion, r.schemeId, b.name.ar], ["EG-2026", "2026.1", "normal", "ضريبة الدخل"]);
  assert.equal(b.taxable.minor, 6_000_000n);
  assert.deepEqual(b.bands.map((x) => x.inBand.minor), [4_000_000n, 1_500_000n, 500_000n, 0n, 0n, 0n]);
  assert.equal(r.yours.minor, 5_775_000n);
});
test("Egypt: one pound above 600,000 pays 4,000 more, as the law has it", () => {
  const { rules } = rulesFor("EG", 2026)!;
  const at = (s: string) => workOut(rules, "normal", parseDecimal(s, "EGP"), zero("EGP")).total.minor;
  assert.equal(at("600001") - at("600000"), 400_025n);
  assert.equal(at("600000.01") - at("600000"), 400_000n);
});
test("the simplified system taxes turnover in a losing year, and gives no figure above its limit", () => {
  const { rules } = rulesFor("EG", 2026)!;
  const loss = workOut(rules, "simplified", parseDecimal("100000", "EGP"), parseDecimal("150000", "EGP"));
  assert.equal(loss.total.minor, 40_000n);
  assert.equal(loss.yours.minor, -5_040_000n);
  assert.throws(() => workOut(rules, "simplified", parseDecimal("20000000.01", "EGP"), zero("EGP")), /closed above/);
});
test("the parts equal the total, and the total and yours equal the profit", () => {
  const r = random(41);
  const all = [...CURRENT, readRules(chained())];
  for (const rules of all) for (const s of rules.schemes) for (let i = 0; i < 2000; i++) {
    const receipts = money(BigInt(r(2 ** 31)) % ((s.receiptsUpTo ?? 10n ** 9n) * 100n), rules.currency), expenses = money(BigInt(r(2 ** 27)), rules.currency);
    const w = workOut(rules, s.id, receipts, expenses);
    assert.equal(sum(w.buckets.map((b) => b.amount), rules.currency).minor, w.total.minor);
    assert.equal(w.total.minor + w.yours.minor, w.profit.minor);
  }
});
test("refuses an unknown scheme, another currency and a negative total", () => {
  const rules = readRules(invented({ tables: rate("10") })), eur = parseDecimal("1", "EUR");
  assert.throws(() => workOut(rules, "x", eur, eur), /no scheme x/);
  assert.throws(() => workOut(rules, "s", parseDecimal("1", "USD"), eur), /works in EUR/);
  assert.throws(() => workOut(rules, "s", money(-1n, "EUR"), eur), /positive/);
});

/** Four percentages in a row, the longest chain the scale holds. */
const chained = () => invented({ share: "92.35", tables: rate("15.31") }, { minus: [{ bucket: "b0", share: "50.01" }], tables: rate("20.03") });

test("share, deduct and minus", () => {
  // 1,000 at 90% = 900, less 100 = 800, at 10% = 80. Then 1,000 less half of 80 = 960, at 20% = 192.
  assert.deepEqual(parts(invented({ share: "90", deduct: 100, tables: rate("10") }, { minus: [{ bucket: "b0", share: "50" }], tables: rate("20") }), "1000"), ["80.00", "192.00"]);
  assert.deepEqual(parts(invented({ deduct: 2000, tables: rate("10") }), "1000"), ["0.00"]);
  // 1 at 92.35% at 15.31% = 0.1413878..., and (1 - 0.1413878 at 50.01%) at 20.03% = 0.1861371... Together 0.33 after one rounding.
  const w = workOut(readRules(chained()), "s", parseDecimal("1", "EUR"), zero("EUR"));
  assert.equal(w.total.minor, 33n);
});
test("credit, minimum, maximum and receiptsOver", () => {
  const b = { tables: rate("10"), credit: 50 };
  assert.deepEqual(parts(invented(b), "1000"), ["50.00"]);
  assert.deepEqual(parts(invented(b), "100"), ["0.00"]); // A credit is never paid out.
  assert.deepEqual(parts(invented({ ...b, minimum: 30 }), "100"), ["30.00"]);
  assert.deepEqual(parts(invented({ ...b, minimum: 30 }), "100", "100"), ["0.00"]); // No profit, no minimum.
  assert.deepEqual(parts(invented({ tables: rate("10"), maximum: 70 }), "1000"), ["70.00"]);
  const over = invented({ tables: rate("10"), minimum: 5, receiptsOver: 1000 });
  assert.deepEqual(parts(over, "1000"), ["0.00"]);
  assert.deepEqual(parts(over, "1000.01"), ["100.00"]);
});
const curve = [
  { from: 0, square: "0", line: "0", plus: "0" },
  { from: 10000, square: "500", line: "1000", plus: "0" },
  { from: 20000, square: "0", line: "2000", plus: "1500.5" },
];
test("a curve, with invented numbers", () => {
  // 15,000: y = 0.5, (500 * 0.5 + 1,000) * 0.5 = 625.   20,000: y = 1, 1,500, still the zone below.
  // 30,000: y = 1, 2,000 + 1,500.5 = 3,500.5, cut to 3,500.   12,345: y = 0.2345, (117.25 + 1,000) * 0.2345 = 261.995..., cut to 261.
  for (const [profit, tax] of [["10000", "0.00"], ["12345", "261.00"], ["12345.99", "261.00"], ["15000", "625.00"], ["20000", "1500.00"], ["30000", "3500.00"]] as const) assert.deepEqual(parts(invented({ curve }), profit), [tax], profit);
  // A curve ends in whole units, so percentages of it start a new chain.
  assert.deepEqual(parts(invented({ curve }, { minus: [{ bucket: "b0", share: "100" }], tables: rate("10") }), "15000"), ["625.00", "1437.50"]);
});

test("refuses each kind of bad file, and says where", () => {
  const bad = (change: (f: Json) => void, why: RegExp) => { const f = egypt(); change(f); assert.throws(() => readRules(f), (e: Error) => { assert.match(e.message, why); assert.match(e.message, /^\S+@\S+, \S+: /); return true; }); };
  const bucket = (f: Json) => f.schemes[0].buckets[0], tables = (f: Json) => bucket(f).tables;
  readRules(egypt());
  // 1. Sources of a figure.
  bad((f) => { delete bucket(f).cite; }, /EG-2026@2026\.1, schemes\[0\]\.buckets\[0\]: has no source/);
  bad((f) => { bucket(f).cite = [99]; }, /source 99 is not in the file/);
  bad((f) => { f.deadlines[0].cite = 99; }, /deadlines\[0\]\.cite: source 99/);
  bad((f) => { f.suggestions[0].cite = 99; }, /suggestions\[0\]\.cite: source 99/);
  // 2. Each source.
  bad((f) => { f.sources[0].url = "http://example.org"; }, /https address/);
  bad((f) => { f.sources[0].publisher = ""; }, /publisher: needs text/);
  bad((f) => { f.sources[0].checkedOn = "2026-02-30"; }, /date it was read/);
  // 3 and 4. The level.
  bad((f) => { f.level = "official"; f.notCounted[0].most = false; f.sources[0].official = false; }, /not the authority's own/);
  bad((f) => { f.level = "official"; f.notCounted[0].most = false; f.sources[1].taxYear = 2025; }, /this source is for 2025/);
  bad((f) => { f.level = "official"; }, /most freelancers pay/);
  bad((f) => { f.notCounted[0].most = false; }, /says estimate, and the content is official/);
  bad((f) => { f.level = "basic"; }, /says basic and holds a figure/);
  bad((f) => { f.schemes = []; f.examples = []; }, /says estimate and holds no figure/);
  // 5. What is not counted.
  bad((f) => { delete f.notCounted; }, /notCounted is missing/);
  bad((f) => { f.notCounted = []; }, /must say what is not counted/);
  // 6. Rates.
  bad((f) => { tables(f)[0].bands[2][0] = 40000; }, /bands must rise/);
  bad((f) => { tables(f)[0].bands[0][0] = 1; }, /start at zero/);
  bad((f) => { tables(f)[5].bands[1][1] = "100.01"; }, /0 to 100 percent/);
  bad((f) => { tables(f)[5].bands[1][1] = 27.5; }, /percentage is text/);
  bad((f) => { tables(f)[5].bands[1][1] = "-1"; }, /percentage is text/);
  bad((f) => { f.schemes[0].buckets.push({ ...bucket(f), id: "two", tables: [{ bands: [[0, "80"]] }] }); }, /more than the whole/);
  // 7. A review.
  bad((f) => { f.reviewedBy = "someone"; }, /reviewedBy: a file cannot say it was reviewed/);
  bad((f) => { f.open[0].en = "Reviewed by an accountant"; }, /open\.0\.en: a file cannot say/);
  // Shapes.
  bad((f) => { f.schemes[0].steps = false; }, /tables\[1\]: the figure jumps here/);
  bad((f) => { f.schemes[1].buckets[0].tables = [{ bands: [[0, "1"]] }]; }, /says steps and has none/);
  bad((f) => { tables(f)[1].bands = [[0, "1"]]; }, /would pay less/);
  bad((f) => { tables(f)[5].upTo = 2000000; }, /last table must have no limit/);
  bad((f) => { tables(f)[1].upTo = 600000; }, /limits must rise/);
  bad((f) => { bucket(f).curve = curve; }, /either tables or a curve/);
  bad((f) => { bucket(f).minus = [{ bucket: "later", share: "50" }]; }, /not an earlier bucket/);
  bad((f) => { bucket(f).maxmum = 5; }, /does not know "maxmum"/);
  bad((f) => { delete f.schemes[0].name.ar; }, /ar is missing/);
  bad((f) => { f.examples = f.examples.filter((e: Json) => e.scheme === "normal"); }, /simplified has no worked example/);
  bad((f) => { f.deadlines[0].month = 2; }, /not a day of every year/);
  bad((f) => { f.currency = "XXX"; }, /XXX is not supported/);
  bad((f) => { f.timeZone = "Africa/Nowhere"; }, /timeZone/);
  bad((f) => { f.version = "2025.1"; }, /must look like 2026\.1/);
  const chain = chained(); chain.schemes[0].buckets.push({ ...chain.schemes[0].buckets[1], id: "b2", minus: [{ bucket: "b1", share: "50" }] });
  assert.throws(() => readRules(chain), /more than four percentages/);
  assert.throws(() => readRules(invented({ curve: [curve[0], { ...curve[1], plus: "9" }, curve[2]] })), /does not meet the zone before/);
  assert.throws(() => readRules(null), /must be an object/);
});

test("a published file never changes under the same version", () => {
  const published = JSON.parse(readFileSync(new URL("published.json", folder), "utf8")) as Record<string, string>;
  const kept = new URL("kept/", folder), seen: Record<string, string> = {};
  for (const dir of [folder, kept]) for (const name of existsSync(dir) ? readdirSync(dir) : []) {
    if (!name.endsWith(".json") || name === "published.json") continue;
    const raw = readFileSync(new URL(name, dir)), f = JSON.parse(raw.toString());
    seen[`${f.country}-${f.taxYear}@${f.version}`] = createHash("sha256").update(raw).digest("hex");
  }
  // Changed a rule? Raise the version, move the old file to rules/kept, and add a line to published.json.
  assert.deepEqual(seen, published);
});
test("a year without a file borrows the nearest earlier one", () => {
  const year = (taxYear: number): Rules => ({ ...rulesFor("EG", 2026)!.rules, taxYear }), have = [year(2026), year(2024)];
  const of = (y: number) => { const f = rulesFor("EG", y, have)!; return [f.rules.taxYear, f.borrowed]; };
  assert.deepEqual([2023, 2024, 2025, 2026, 2027].map(of), [[2024, true], [2024, false], [2024, true], [2026, false], [2026, true]]);
  assert.equal(rulesFor("QQ", 2026), null);
});
test("counts one level for each country, from its newest file", () => {
  const eg = rulesFor("EG", 2026)!.rules;
  assert.deepEqual(ruleCounts([eg, { ...eg, taxYear: 2025, level: "official" }, { ...eg, country: "ZZ", level: "basic" }]), { official: 0, estimate: 1, basic: 1 });
  const now = ruleCounts();
  assert.equal(now.official + now.estimate + now.basic, new Set(CURRENT.map((r) => r.country)).size);
});
test("nothing a screen needs imports from node", () => {
  for (const name of ["format", "engine"]) assert.doesNotMatch(readFileSync(new URL(`../src/rules/${name}.ts`, import.meta.url), "utf8"), /["']node:/);
});
