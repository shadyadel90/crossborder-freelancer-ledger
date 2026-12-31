import assert from "node:assert/strict";
import { test } from "node:test";
import { type PublishedRate, type RateSource, convert, offerRate, parseDecimal, parseRate, toDecimal } from "../src/index.ts";

// Invented figures.
const p = (source: RateSource, quote: string, day: string, rate: string): PublishedRate => ({ source, quote, day, rate });
const offer = (from: string, to: string, day: string, rows: PublishedRate[]) => { const o = offerRate(from, to, day, rows); assert.ok(typeof o === "object", String(o)); return o; };
const D = "2026-12-22", ecb = [p("ecb", "USD", D, "1.2500"), p("ecb", "JPY", D, "160.00"), p("ecb", "GBP", D, "0.80000")];

test("a published pair is given as it is, turned round, or through the currency both share", () => {
  assert.deepEqual(offer("EUR", "USD", D, ecb), { rate: "1.25", source: "ecb", name: "European Central Bank", day: D, quarterly: false, through: null });
  assert.deepEqual([offer("USD", "EUR", D, ecb).rate, offer("USD", "EUR", D, ecb).through], ["0.8", null]);
  assert.deepEqual([offer("USD", "GBP", D, ecb).rate, offer("USD", "GBP", D, ecb).through], ["0.64", "EUR"]);
  assert.equal(offerRate("USD", "USD", D, ecb), "SAME_CURRENCY"); assert.equal(offerRate("USD", "EGP", D, ecb), "NO_RATE");
});
test("rounded once, half away from zero, to ten decimals", () => {
  assert.equal(offer("USD", "EUR", D, [p("ecb", "USD", D, "3")]).rate, "0.3333333333");
  assert.equal(offer("USD", "EUR", D, [p("ecb", "USD", D, "1.5")]).rate, "0.6666666667");
  // 1 / 2048 = 0.00048828125, whose eleventh decimal is a five.
  assert.equal(offer("USD", "EUR", D, [p("ecb", "USD", D, "2048")]).rate, "0.0004882813");
  assert.equal(offer("EUR", "USD", D, [p("ecb", "USD", D, "100")]).rate, "100");
});
test("a rate too small or too large for an entry is not offered", () => {
  assert.equal(offerRate("IDR", "EUR", D, [p("ecb", "IDR", D, "20000000")]), "OUT_OF_RANGE");
  assert.equal(offerRate("USD", "IDR", D, [p("ecb", "IDR", D, "999999999"), p("ecb", "USD", D, "0.5")]), "OUT_OF_RANGE");
});
test("seven days for the daily source, a hundred for the quarterly one, and never from after the day", () => {
  assert.equal(offer("EUR", "USD", "2026-12-29", ecb).day, D); assert.equal(offerRate("EUR", "USD", "2026-12-30", ecb), "NO_RATE"); assert.equal(offerRate("EUR", "USD", "2026-12-21", ecb), "NO_RATE");
  const t = [p("treasury", "EGP", "2026-09-30", "50.0")];
  assert.deepEqual(offer("USD", "EGP", "2027-01-08", t), { rate: "50", source: "treasury", name: "US Treasury", day: "2026-09-30", quarterly: true, through: null });
  assert.equal(offerRate("USD", "EGP", "2027-01-09", t), "NO_RATE"); assert.equal(offerRate("USD", "EGP", "2026-09-29", t), "NO_RATE");
});
test("the daily source comes first, and the other one where it says nothing", () => {
  const both = [...ecb, p("treasury", "EUR", D, "0.9"), p("treasury", "EGP", D, "45")];
  assert.equal(offer("USD", "EUR", D, both).source, "ecb");
  const egp = offer("EUR", "EGP", D, both); assert.deepEqual([egp.source, egp.rate, egp.through], ["treasury", "50", "USD"]);
});
test("both sides of a daily rate are of one day, and a quarterly pair names its older day", () => {
  const rows = [p("ecb", "USD", "2026-12-21", "1.2"), p("ecb", "JPY", "2026-12-21", "150"), p("ecb", "USD", D, "1.25")];
  const o = offer("USD", "JPY", D, rows); assert.deepEqual([o.day, o.rate], ["2026-12-21", "125"]); assert.equal(offer("EUR", "USD", D, rows).day, D);
  const q = offer("BRL", "EGP", D, [p("treasury", "BRL", "2026-09-30", "5"), p("treasury", "BRL", "2026-12-15", "6"), p("treasury", "EGP", "2026-09-30", "48")]);
  assert.deepEqual([q.rate, q.day, q.quarterly, q.through], ["8", "2026-09-30", true, "USD"]);
});
test("currencies without decimals and with three convert as an entry does", () => {
  const rows = [...ecb, p("treasury", "KWD", D, "0.3"), p("treasury", "JPY", D, "150")];
  const at = (from: string, to: string, amount: string) => { const { rate, day } = offer(from, to, D, rows); return toDecimal(convert(parseDecimal(amount, from), { id: "", base: from, quote: to, ...parseRate(rate), source: "", isSample: true, asOf: day, capturedAt: day })); };
  assert.equal(at("EUR", "JPY", "10.55"), "1688"); assert.equal(at("USD", "KWD", "100.00"), "30.000"); assert.equal(at("KWD", "JPY", "0.300"), "150"); assert.equal(at("JPY", "KWD", "150000"), "300.000");
});
