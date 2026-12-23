import assert from "node:assert/strict";
import { test } from "node:test";
import { PACKS, money } from "@ledger/domain";
import { formatAmount, formatDate, localeFor, packNote, translate } from "../src/index.ts";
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
test("every label a rule pack uses has words", () => {
  for (const p of Object.values(PACKS)) for (const x of [...p.buckets, ...p.deadlines]) assert.ok(x.labelKey in en, x.labelKey);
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
test("every note a pack shows has Arabic", () => {
  for (const p of Object.values(PACKS)) for (const x of [...p.citations.map((c) => c.supports), ...p.notConfirmed, ...p.notes.map((n) => n.text), ...p.deadlines.map((d) => d.appliesWhen)]) assert.notEqual(packNote("ar", x), x, x);
});
