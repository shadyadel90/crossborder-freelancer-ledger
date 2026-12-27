import assert from "node:assert/strict";
import { test } from "node:test";
import { CURRENCIES, MoneyError, add, allocate, convert, divideRounded, exponentOf, identitySnapshot, money, parseDecimal, parseRate, rateToString, sum, toDecimal } from "../src/index.ts";
import type { Currency, FxSnapshot } from "../src/index.ts";
import { random } from "./random.ts";

const fx = (base: Currency, quote: Currency, rate: string): FxSnapshot =>
  ({ id: "t", base, quote, ...parseRate(rate), source: "SAMPLE", isSample: true, asOf: "2026-01-01", capturedAt: "2026-01-01" });

test("parses with the decimals each currency has", () => {
  assert.equal(parseDecimal("1234.5", "USD").minor, 123450n);
  assert.equal(parseDecimal("1234", "JPY").minor, 1234n);
  assert.equal(parseDecimal("1.234", "KWD").minor, 1234n);
  assert.equal(parseDecimal("-0.01", "EGP").minor, -1n);
});
test("refuses extra decimals instead of rounding them away", () => {
  assert.throws(() => parseDecimal("10.005", "USD"), MoneyError);
  assert.throws(() => parseDecimal("10.5", "JPY"), MoneyError);
});
test("refuses separators, exponents, signs and blanks", () => {
  for (const bad of ["1,234.50", "1e5", "", " 1", "+1", ".5", "1.", "NaN", "١٢"]) assert.throws(() => parseDecimal(bad, "USD"), MoneyError, bad);
});
test("decimal text survives a round trip in every currency", () => {
  const r = random(7);
  for (const c of CURRENCIES) for (let i = 0; i < 200; i++) {
    const m = money(BigInt(r(1e9)) * (r(2) ? 1n : -1n), c);
    assert.equal(parseDecimal(toDecimal(m), c).minor, m.minor);
  }
});
test("rounds half away from zero, on both sides", () => {
  assert.deepEqual([[5n, 2n], [-5n, 2n], [4n, 3n], [5n, 3n], [-4n, 3n], [1n, 2n], [0n, 9n]].map(([a, b]) => divideRounded(a!, b!)), [3n, -3n, 1n, 2n, -1n, 1n, 0n]);
});
test("will not add two currencies", () => {
  assert.throws(() => add(money(1n, "USD"), money(1n, "EUR")), /without an FX snapshot/);
});
test("allocated parts always add up, 5,000 random splits", () => {
  const r = random(42);
  for (let i = 0; i < 5000; i++) {
    const total = money(BigInt(r(1e8)) * (r(4) ? 1n : -1n), "GBP");
    const weights = Array.from({ length: 1 + r(6) }, () => BigInt(r(1000)));
    weights[0]! += 1n;
    assert.equal(sum(allocate(total, weights), "GBP").minor, total.minor);
  }
});
test("allocation ties go to the earlier part", () => {
  assert.deepEqual(allocate(money(100n, "USD"), [1n, 1n, 1n]).map((m) => m.minor), [34n, 33n, 33n]);
});
test("converts between currencies with different decimals", () => {
  assert.equal(convert(parseDecimal("100.00", "USD"), fx("USD", "JPY", "150.25")).minor, 15025n);
  assert.equal(convert(parseDecimal("15025", "JPY"), fx("JPY", "KWD", "0.002")).minor, 30050n);
  assert.equal(convert(parseDecimal("0.01", "USD"), fx("USD", "EGP", "50.5")).minor, 51n);
});
test("conversion refuses the wrong pair and a zero rate", () => {
  assert.throws(() => convert(money(1n, "EUR"), fx("USD", "EGP", "50")), MoneyError);
  assert.throws(() => parseRate("0.000"), MoneyError);
});
test("a rate keeps the digits it was given", () => {
  for (const s of ["50.2500", "0.0021", "1", "1.10"]) assert.equal(rateToString(parseRate(s)), s);
});
test("identity snapshot changes nothing", () => {
  assert.equal(convert(money(12345n, "GBP"), identitySnapshot("GBP", "2026-01-01")).minor, 12345n);
});
test("every currency in use has the decimals of ISO 4217, and funds, metals and test codes are left out", () => {
  assert.equal(CURRENCIES.length, 155);
  const with0 = CURRENCIES.filter((c) => exponentOf(c) === 0), with3 = CURRENCIES.filter((c) => exponentOf(c) === 3);
  assert.deepEqual(with0, ["BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF"]);
  assert.deepEqual(with3, ["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]);
  for (const c of CURRENCIES) assert.ok([0, 2, 3].includes(exponentOf(c)), c);
  for (const c of ["XAU", "XDR", "CLF", "XTS", "XXX", "BGN", "constructor"]) assert.throws(() => money(1n, c), MoneyError);
});
