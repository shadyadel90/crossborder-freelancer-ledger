import assert from "node:assert/strict";
import { test } from "node:test";
import { money } from "@ledger/domain";
import { deadlinesOut, rulesFor, setAsideOut } from "@ledger/domain/rules";
import { GATES } from "../../../evals/gates.ts";
import { formatAmount, formatDate, countryName, localeFor, packNote, translate } from "../src/index.ts";
import { ar } from "../src/ar.ts";
import { en, type MessageKey } from "../src/en.ts";

const slots = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();

test("Arabic has every message and keeps every blank to fill, except where the words carry the number", () => {
  const spelled = new Set(["cal.days.one", "cal.days.two"]);
  for (const k of Object.keys(en) as MessageKey[]) {
    assert.ok(ar[k]?.trim(), k);
    if (!spelled.has(k)) assert.deepEqual(slots(ar[k]), slots(en[k]), k);
  }
});
test("Arabic text uses Arabic punctuation and one digit style", () => {
  for (const [k, v] of Object.entries(ar)) {
    assert.doesNotMatch(v, /[\u0600-\u06FF]\s?[,;?]/, k);
    assert.doesNotMatch(v, /[٠-٩]/, k);
  }
});
test("no em dash in any message", () => {
  for (const v of [...Object.values(en), ...Object.values(ar)]) assert.doesNotMatch(v, /\u2014/);
});
test("amounts are grouped exactly, past what a float can hold", () => {
  assert.equal(formatAmount(money(123456789012345678901n, "USD")), "1,234,567,890,123,456,789.01");
  assert.equal(formatAmount(money(-5n, "EGP")), "\u22120.05");
  assert.equal(formatAmount(money(185000n, "JPY")), "185,000");
  assert.equal(formatAmount(money(312750n, "KWD")), "312.750");
});
test("dates follow the country", () => {
  assert.equal(formatDate(localeFor("en", "US"), "2026-11-03"), "Nov 3, 2026");
  assert.equal(formatDate(localeFor("en", "GB"), "2026-11-03"), "3 Nov 2026");
  assert.match(formatDate(localeFor("ar", "EG"), "2026-11-03", "full"), /نوفمبر/);
  assert.equal(translate(localeFor("en", "US"), "evals.of", { a: 1, b: 2 }), "1 of 2");
});
test("every safety rule has Arabic", () => {
  for (const g of GATES) assert.notEqual(packNote("ar", g.claim), g.claim, g.claim);
});
test("every key that a phone app needs for a bucket or a date has words", () => {
  for (const c of ["EG", "GB", "US"]) {
    const { rules } = rulesFor(c, 2026), nothing = { receipts: money(0n, rules.currency), expenses: money(0n, rules.currency), used: 0 };
    for (const s of rules.schemes) for (const b of setAsideOut(rules, 2026, nothing, { schemeId: s.id, own: null }).buckets) assert.ok(b.labelKey in en, b.labelKey);
    for (const d of deadlinesOut(rules, "2026-12-27")) assert.ok(d.labelKey in en, d.labelKey);
  }
});
test("a country has its name in the language on screen", () => {
  assert.deepEqual(["FR", "XK"].map((c) => countryName(localeFor("en", "FR"), c)), ["France", "Kosovo"]);
  assert.equal(countryName(localeFor("ar", "FR"), "FR"), "فرنسا");
});
