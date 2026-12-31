import assert from "node:assert/strict";
import { test } from "node:test";
import { type Currency, type PageKind, type Seen, addDays, likelySame, money } from "../src/index.ts";

const seen = (over: Partial<Seen> & { entryId?: string } = {}): Seen & { entryId: string } =>
  ({ entryId: "a", date: "2026-06-15", direction: "in", amount: money(100_00n, "USD"), home: money(5000_00n, "EGP"), page: "p1", kind: "statement", ...over });
const other = (kind: PageKind, days: number, over: Partial<Seen> = {}) => seen({ page: "p2", kind, date: addDays("2026-06-15", days), ...over });
const asks = (e: Seen & { entryId: string }) => likelySame(seen(), [e]).length === 1;

test("one amount in one currency: 45 days between two kinds of page, 3 days on one kind, either way", () => {
  for (const sign of [1, -1]) {
    assert.deepEqual([45, 46].map((d) => asks(other("receipt", d * sign))), [true, false]);
    assert.deepEqual([45, 46].map((d) => asks(other("hand", d * sign, { page: null }))), [true, false]);
    assert.deepEqual([3, 4].map((d) => asks(other("statement", d * sign))), [true, false]);
  }
  assert.equal(asks(other("receipt", 0, { amount: money(100_01n, "USD") })), false, "one cent more is another amount");
});
test("two currencies and two kinds of page: the home amounts are at most 3 percent of the larger one apart, within 45 days", () => {
  const euro = (kind: PageKind, days: number, home: bigint) => other(kind, days, { amount: money(90_00n, "EUR" as Currency), home: money(home, "EGP") });
  assert.deepEqual([4850_00n, 4849_99n].map((h) => asks(euro("payout", 45, h))), [true, false], "150.00 of 5,000.00");
  assert.deepEqual([5154_63n, 5154_64n].map((h) => asks(euro("payout", 0, h))), [true, false], "the larger one counts, whichever it is");
  assert.equal(asks(euro("payout", 46, 5000_00n)), false);
  assert.equal(asks(euro("statement", 0, 5000_00n)), false, "one kind of page");
});
test("the other direction and the same page are never asked about, and typed entries are compared", () => {
  assert.equal(asks(other("receipt", 0, { direction: "out" })), false);
  assert.equal(asks(other("statement", 0, { page: "p1" })), false);
  const typed = seen({ page: null, kind: "hand" });
  assert.equal(likelySame(typed, [typed]).length, 1);
});
test("at most three come back, nearest day first", () => {
  const near = [5, 1, 9, 3, 2].map((d) => ({ ...other("receipt", d), entryId: `e${d}` }));
  assert.deepEqual(likelySame(seen(), near).map((e) => e.entryId), ["e1", "e2", "e3"]);
});
