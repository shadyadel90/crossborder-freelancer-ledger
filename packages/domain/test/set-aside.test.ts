import assert from "node:assert/strict";
import { test } from "node:test";
import { DISCLAIMER, calculateSetAside, marginalSetAside, money, parseDecimal, sum, zero } from "../src/index.ts";
import type { Money } from "../src/index.ts";
import { PACKS } from "../src/packs/index.ts";
import { type RulePack, validatePack } from "../src/rule-pack.ts";
import { random } from "./random.ts";

const gbp = (s: string) => parseDecimal(s, "GBP");

test("UK demo pack, worked by hand", () => {
  // Profit 50,000: 30,000 at 17% + 10,000 at 33% = 8,400; 40,000 at 5% = 2,000.
  const r = calculateSetAside(PACKS.GB, gbp("52000.00"), gbp("2000.00"));
  assert.deepEqual(r.buckets.map((b) => b.amount.minor), [840000n, 200000n]);
  assert.equal(r.total.minor, 1040000n);
  assert.equal(r.yours.minor, 3960000n);
});
test("Egypt demo pack, worked by hand", () => {
  // Profit 600,000: 400,000 at 7% + 100,000 at 14% = 42,000; 600,000 at 3% = 18,000.
  const r = calculateSetAside(PACKS.EG, parseDecimal("600000", "EGP"), zero("EGP"));
  assert.deepEqual(r.buckets.map((b) => b.amount.minor), [4200000n, 1800000n]);
});
test("US demo pack, worked by hand", () => {
  // Profit 70,000: 13% = 9,100; 45,000 at 11% + 10,000 at 23% = 7,250.
  const r = calculateSetAside(PACKS.US, parseDecimal("70000", "USD"), zero("USD"));
  assert.deepEqual(r.buckets.map((b) => b.amount.minor), [910000n, 725000n]);
});
test("a loss sets aside nothing", () => {
  const r = calculateSetAside(PACKS.US, parseDecimal("100", "USD"), parseDecimal("250", "USD"));
  assert.equal(r.total.minor, 0n);
  assert.equal(r.yours.minor, -15000n);
});
test("buckets equal the total, and total plus yours equals profit, 6,000 random years", () => {
  const r = random(99);
  for (const pack of Object.values(PACKS)) for (let i = 0; i < 2000; i++) {
    const receipts = money(BigInt(r(2 ** 31)), pack.homeCurrency);
    const expenses = money(BigInt(r(2 ** 28)), pack.homeCurrency);
    const s = calculateSetAside(pack, receipts, expenses);
    assert.equal(sum(s.buckets.map((b) => b.amount), pack.homeCurrency).minor, s.total.minor);
    assert.equal(s.total.minor + s.yours.minor, s.profit.minor);
  }
});
test("receipt by receipt set-asides add up to the year's total", () => {
  const r = random(5);
  for (const pack of Object.values(PACKS)) {
    let receipts: Money = zero(pack.homeCurrency), running = 0n;
    const expenses = zero(pack.homeCurrency);
    for (let i = 0; i < 300; i++) {
      const next = money(BigInt(r(5_000_000)), pack.homeCurrency);
      running += marginalSetAside(pack, { receipts, expenses }, next).minor;
      receipts = money(receipts.minor + next.minor, pack.homeCurrency);
    }
    assert.equal(running, calculateSetAside(pack, receipts, expenses).total.minor);
  }
});
test("more profit never lowers the set-aside", () => {
  let last = -1n;
  for (let u = 0; u < 120_000; u += 777) {
    const t = calculateSetAside(PACKS.GB, gbp(String(u)), zero("GBP")).total.minor;
    assert.ok(t >= last); last = t;
  }
});
test("refuses the wrong currency and negative totals", () => {
  assert.throws(() => calculateSetAside(PACKS.GB, parseDecimal("1", "USD"), zero("GBP")));
  assert.throws(() => calculateSetAside(PACKS.GB, gbp("-1"), zero("GBP")));
});
test("every pack carries the disclaimer word for word and says it is a demo", () => {
  assert.equal(DISCLAIMER, "Estimates only. NOT licensed tax, legal, or accounting advice. Verify every rule pack with a licensed accountant in your jurisdiction.");
  for (const p of Object.values(PACKS)) {
    assert.equal(p.disclaimer, DISCLAIMER);
    assert.equal(p.status, "ILLUSTRATIVE_DEMO_ONLY");
    assert.ok(p.notConfirmed.length > 0);
    assert.ok(p.citations.every((c) => c.url.startsWith("https://") && c.checkedOn));
  }
});
test("a broken pack does not load", () => {
  const change = (c: Partial<RulePack>) => () => validatePack({ ...PACKS.GB, ...c });
  assert.throws(change({ disclaimer: "trust me" as never }), /disclaimer/);
  assert.throws(change({ buckets: [] }), /at least one/);
  assert.throws(change({ buckets: [{ ...PACKS.GB.buckets[0]!, bands: [{ fromUnits: 5n, basisPoints: 1n }] }] }), /start at zero/);
  assert.throws(change({ buckets: [0, 1].map((i) => ({ ...PACKS.GB.buckets[i]!, bands: [{ fromUnits: 0n, basisPoints: 6000n }] })) }), /more than all/);
});
