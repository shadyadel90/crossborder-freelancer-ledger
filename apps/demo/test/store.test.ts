import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { CURRENCIES, type CountryCode, exponentOf, lockEntry } from "@ledger/domain";
import { HISTORY, hasSampleRate } from "../../../evals/story.ts";
import { DEMO_NOW, DOCUMENTS } from "../src/data.ts";
import { type Line, MODEL, Workspace, refusal } from "../src/store.ts";

const COUNTRIES: CountryCode[] = ["EG", "GB", "US"];
const csv = (id: string) => readFileSync(new URL(`../../../evals/fixtures/${id}`, import.meta.url), "utf8");

test("every country opens with a ledger that adds up", () => {
  for (const c of COUNTRIES) {
    const w = new Workspace(c), s = w.figure().worked!;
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
  const line = lines[0]!, before = w.figure().worked!.total.minor;
  w.confirm(line);
  const { effect, entry } = w.preview(line);
  assert.equal(entry.home.minor, 12_060_000n);
  assert.equal(w.figure().worked!.total.minor, before, "a preview stores nothing");
  w.lock(line);
  assert.equal(w.figure().worked!.total.minor - before, effect!.minor);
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
    assert.equal(all, w.figure().worked!.receipts.minor, c);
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
/** Puts one checked line through confirm and lock, as the screens do. */
function put(w: Workspace, date: string, amount: string, currency: string, direction: "in" | "out" = "in"): Line {
  const fields = { date, description: "test", direction, amount, currency };
  const line: Line = { draft: { ...fields }, proposed: fields, confirmed: null, entry: null, error: null };
  w.confirm(line);
  assert.equal(line.error, null);
  w.lock(line);
  return line;
}
const row = (w: Workspace, currency: string) => w.income().rows.find((r) => r.currency === currency);

test("the UK year opens on 6 April: the 5th is left out and the 6th is in the first month", () => {
  const w = new Workspace("GB");
  assert.deepEqual([w.income().months[0], w.income().months[11]], ["2026-04-01", "2027-03-01"]);
  const april = row(w, "GBP")!.byMonth[0]!.minor;
  put(w, "2026-04-05", "100.00", "GBP");
  assert.equal(row(w, "GBP")!.byMonth[0]!.minor, april);
  put(w, "2026-04-06", "100.00", "GBP");
  assert.equal(row(w, "GBP")!.byMonth[0]!.minor, april + 10_000n);
  assert.equal(row(w, "EUR")!.byMonth[5]!.minor, 355_880n, "September is the sixth month, at the stored rate");
});
test("a correction replaces the old amount in the income", () => {
  const w = new Workspace("US"), before = row(w, "USD")!.home.minor;
  const { entry } = put(w, "2026-11-02", "500.00", "USD");
  w.correct(entry!, "50.00");
  assert.equal(row(w, "USD")!.home.minor - before, 5_000n);
  assert.equal(row(w, "USD")!.byMonth[10]!.minor, 5_000n);
});
test("money out and other years leave no mark and no income", async () => {
  const w = new Workspace("US"), rows = () => w.income().rows.map((r) => [r.currency, r.home.minor, r.waiting.join("")].join());
  const before = rows();
  put(w, "2025-12-31", "900.00", "USD");
  put(w, "2026-02-01", "20.00", "USD", "out");
  assert.deepEqual(rows(), before);
  const { lines } = await w.read("d06", csv("d06-no-currency.csv"));
  for (const [i, d] of ["2025-12-31", "2026-12-24"].entries()) lines[i]!.draft = { date: d, description: "", direction: "in", amount: "1.00", currency: "USD" };
  for (const l of lines.slice(2)) l.draft = { ...l.draft, direction: "out" };
  assert.deepEqual(rows(), before, "last year, a future date and money out");
});
test("a currency with a sample rate lands, whatever its decimals, and any other is refused beside its field", () => {
  let known = 0;
  for (const c of COUNTRIES) for (const currency of CURRENCIES) {
    const w = new Workspace(c), amount = exponentOf(currency) === 0 ? "10000" : "100.00", home = w.rules.currency;
    if (currency !== home && !hasSampleRate(home as "EGP", currency)) { assert.equal(refusal(() => w.snapshot({ currency, date: "2026-11-02" })), "NO_SAMPLE"); continue; }
    known++;
    assert.ok(put(w, "2026-11-02", amount, currency).entry!.home.minor > 0n, `${currency} in ${c}`);
  }
  assert.equal(known, 33);
});
test("a chosen way of counting and a percentage of your own change the figure, and taking them off brings it back", () => {
  const w = new Workspace("EG"), first = w.answer(), receipts = w.figure().worked!.receipts.minor;
  w.choice = { schemeId: "simplified", own: null };
  assert.equal(w.answer().scheme, "simplified");
  assert.ok(w.figure().worked!.total.minor * 200n <= receipts + 200n, "a small share of what came in");
  w.choice = { schemeId: null, own: 1000n };
  assert.deepEqual([w.answer().own, w.answer().buckets.length, w.answer().scheme], [1000, 1, null]);
  w.choice = { schemeId: null, own: null };
  assert.deepEqual(w.answer(), first);
});
test("a page with a locked line is not read again", async () => {
  const w = new Workspace("EG"), text = csv("d01-wallet-usd.csv");
  const first = await w.read("d01", text);
  w.confirm(first.lines[0]!); w.lock(first.lines[0]!);
  const waiting = w.waiting().length, income = row(w, "USD")!.home.minor;
  assert.equal(await w.read("d01", text + "\n"), first);
  assert.equal(w.waiting().length, waiting);
  assert.equal(row(w, "USD")!.home.minor, income);
});
