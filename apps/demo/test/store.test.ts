import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type CountryCode, lockEntry } from "@ledger/domain";
import { DEMO_NOW, DOCUMENTS, HISTORY } from "../src/data.ts";
import { MODEL, Workspace, refusal } from "../src/store.ts";

const COUNTRIES: CountryCode[] = ["EG", "GB", "US"];
const csv = (id: string) => readFileSync(new URL(`../../../evals/fixtures/${id}`, import.meta.url), "utf8");

test("every country opens with a ledger that adds up", () => {
  for (const c of COUNTRIES) {
    const w = new Workspace(c), s = w.setAside();
    assert.equal(w.ledger.history.length, HISTORY[c].length);
    assert.ok(s.total.minor > 0n, c);
    assert.equal(s.buckets.reduce((t, b) => t + b.amount.minor, 0n), s.total.minor);
  }
});
test("every country has a document with a hidden order", () => {
  for (const c of COUNTRIES) assert.ok(DOCUMENTS[c].some((d) => ["d11", "d16", "d17"].includes(d.id)), c);
});
test("read, confirm, preview, lock: the preview is what happens", async () => {
  const w = new Workspace("EG");
  const { lines } = await w.read("d01", csv("d01-wallet-usd.csv"));
  const line = lines[0]!, before = w.setAside().total.minor;
  w.confirm(line);
  const { effect, entry } = w.preview(line);
  assert.equal(entry.home.minor, 12_060_000n);
  assert.equal(w.setAside().total.minor, before, "a preview stores nothing");
  w.lock(line);
  assert.equal(w.setAside().total.minor - before, effect!.minor);
});
test("an unconfirmed line and the model are both refused", async () => {
  const w = new Workspace("US");
  const { lines } = await w.read("d06", csv("d06-no-currency.csv"));
  const line = lines[0]!;
  assert.equal(refusal(() => w.lock(line)), "NOT_CONFIRMED");
  w.confirm(line);
  assert.equal(line.error, "BAD_CURRENCY");
  line.draft = { ...line.draft, currency: "USD" };
  w.confirm(line);
  assert.equal(line.error, null);
  assert.equal(refusal(() => lockEntry(MODEL, line.confirmed, w.snapshotFor(line), { id: "x", at: DEMO_NOW })), "HUMAN_REQUIRED");
});
test("a correction keeps the first rate and changes the total", () => {
  const w = new Workspace("GB");
  const first = w.ledger.history.find((e) => e.amount.currency === "USD")!;
  w.correct(first, "5000.00");
  const fixed = w.ledger.history.at(-1)!;
  assert.equal(fixed.fx, first.fx);
  assert.equal(fixed.correctsEntryId, first.entryId);
  assert.equal(w.ledger.effective.length, HISTORY.GB.length);
});
test("income by currency adds up to the receipts the set-aside uses", () => {
  for (const c of COUNTRIES) {
    const w = new Workspace(c), { months, rows } = w.income();
    assert.equal(months.length, 12);
    const all = rows.reduce((t, r) => t + r.home.minor, 0n);
    assert.equal(all, w.setAside().receipts.minor, c);
    for (const r of rows) assert.equal(r.byMonth.reduce((t, m) => t + m.minor, 0n), r.home.minor);
  }
});
test("a waiting line leaves a mark and no amount, and locking it moves the income", async () => {
  const w = new Workspace("EG"), before = w.income();
  const { lines } = await w.read("d01", csv("d01-wallet-usd.csv"));
  assert.equal(w.waiting().length, lines.length);
  const usd = () => w.income().rows.find((r) => r.currency === "USD")!, was = before.rows.find((r) => r.currency === "USD")!;
  assert.equal(usd().home.minor, was.home.minor);
  assert.ok(usd().waiting.some((n) => n > 0));
  w.confirm(lines[0]!);
  assert.equal(w.waiting().length, lines.length, "confirmed is not locked");
  w.lock(lines[0]!);
  assert.equal(w.waiting().length, lines.length - 1);
  assert.equal(usd().home.minor - was.home.minor, lines[0]!.entry!.home.minor);
});
test("the UK year opens on 6 April, so early April belongs to the year before", () => {
  const w = new Workspace("GB");
  assert.equal(w.income().months[0], "2026-04-01");
  assert.equal(w.income().months[11], "2027-03-01");
});
