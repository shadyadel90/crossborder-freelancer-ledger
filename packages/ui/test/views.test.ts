import assert from "node:assert/strict";
import { test } from "node:test";
import { type Currency, money, parseRate } from "@ledger/domain";
import { type Lang, localeFor } from "@ledger/i18n";
import { type LineModel, createViews, esc, share, toLatinDigits } from "../src/index.ts";

const at = (lang: Lang = "en") => createViews({ lang: () => lang, locale: () => localeFor(lang, "EG"), icons: {}, open: new Set() });
const HOSTILE = `"><img src=x onerror=alert(1)>`;
const fields = { date: "2026-11-02", description: HOSTILE, direction: "in" as const, amount: "1850.00", currency: "USD" as Currency };
const line = (more: Partial<LineModel> = {}): LineModel => ({ key: "d1-0", index: 0, proposed: fields, draft: fields, error: null, checked: null, landing: null, rate: null, locked: false, ...more });
const checked = { ...fields, amount: money(185_000n, "USD") };
const fx = { id: "", base: "USD" as const, quote: "EGP" as const, ...parseRate("50.125"), source: HOSTILE, isSample: false, asOf: "2026-11-02", capturedAt: "2026-11-02T10:00:00Z" };
const text = (html: string) => html.replace(/<[^>]+>/g, "");
const noMarkup = (html: string) => { assert.doesNotMatch(html, /<img/); assert.match(html, /&#60;img|&lt;img/); };

test("text from a page or a person never becomes markup", () => {
  const v = at();
  noMarkup(v.lineView(line()));
  noMarkup(v.lineView(line({ checked, landing: { fx, home: money(9_273_125n, "EGP"), effect: null } })));
  noMarkup(v.lineView(line({ checked, rate: { base: "USD", quote: "EGP", rate: "", source: HOSTILE, asOf: "", reason: HOSTILE, error: null } })));
  noMarkup(v.ledgerList("EGP", [{ entryId: "e1", ...checked, home: money(9_273_125n, "EGP"), fx, fxReason: HOSTILE, correctsEntryId: null, replaced: false, readBy: HOSTILE, confirmedAt: "2026-11-02", person: HOSTILE }], () => ""));
  assert.equal(esc(`<&'">`), "&#60;&#38;&#39;&#34;&#62;");
});
test("a line is locked only after it was checked, and never while a rate is missing", () => {
  const v = at();
  assert.doesNotMatch(v.lineView(line()), /data-act="lock"/);
  assert.doesNotMatch(v.lineView(line({ checked, rate: { base: "USD", quote: "EGP", rate: "", source: "", asOf: "", reason: null, error: null } })), /data-act="lock"/);
  const ready = v.lineView(line({ checked, landing: { fx, home: money(9_273_125n, "EGP"), effect: null } }));
  assert.match(ready, /data-act="lock"/); assert.match(text(ready), /92,731\.25/);
  assert.doesNotMatch(v.lineView(line({ checked, landing: { fx, home: money(9_273_125n, "EGP"), effect: null }, locked: true })), /data-act="lock"/);
});
test("what the page does not settle is asked alone, and never filled in", () => {
  const v = at();
  for (const [name, label] of [["amount", "How much is this?"], ["date", "What day was this?"], ["currency", "Which currency is this?"], ["direction", "Did this come in or go out?"]] as const) {
    const asked = v.lineView(line({ draft: { ...fields, [name]: null } }));
    assert.deepEqual([...asked.matchAll(/data-field="(\w+)"/g)].map((m) => m[1]), [name], "one field, and it is the missing one");
    assert.ok(text(asked).includes(label.replace("'", "&#39;"))); assert.match(asked, /class="f f-\w+ need"/); assert.doesNotMatch(asked, /data-act="lock"/);
  }
  assert.equal(v.lineView(line({ editing: true })).match(/data-field=/g)?.length, 5, "every field for a person who chose to edit");
});
test("a statement says it is saved only when every line is in the ledger", () => {
  const v = at(), done = line({ checked, landing: { fx, home: money(9_273_125n, "EGP"), effect: null }, locked: true }), page = (lines: LineModel[]) => v.readingView({ text: "", flags: [], trace: [], lines });
  assert.match(page([done, { ...done, key: "d1-1", index: 1 }]), /2 lines saved/);
  assert.doesNotMatch(page([done, line({ key: "d1-1", index: 1 })]), /lines? saved/);
  assert.match(text(v.readingView({ text: "", flags: [], trace: [], lines: [done], total: money(10_111_215n, "EGP") })), /1 line saved[^]*101,112\.15/);
});
test("the ledger is cut by month and loses no entry", () => {
  const e = (entryId: string, date: string) => ({ entryId, ...checked, date, home: money(9_273_125n, "EGP"), fx, correctsEntryId: null, replaced: false, readBy: null, confirmedAt: date });
  const html = at().ledgerList("EGP", [e("a", "2026-11-02"), e("b", "2026-10-26"), e("c", "2026-10-05")], () => "");
  assert.deepEqual([...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]), ["November 2026", "October 2026"]); assert.equal(html.match(/<li class="entry/g)?.length, 3);
});
test("every refusal is shown beside its field, or above the button when it has none", () => {
  const v = at();
  assert.match(v.lineView(line({ error: "BAD_AMOUNT" })), /id="amount-d1-0"[^>]*aria-invalid="true"/);
  assert.match(v.lineView(line({ error: "OFFLINE" })), /role="alert"[^]*What you typed is still here/);
  assert.equal(v.kit.problem("A_CODE_FROM_LATER"), v.kit.problem("INTERNAL"));
  assert.match(v.kit.problem("WAIT", 30), /30/);
});
test("the disclaimer is on the notice in its exact words in both languages", () => {
  for (const lang of ["en", "ar"] as const) assert.match(at(lang).notice(), /Estimates only\. NOT licensed tax, legal, or accounting advice\. Verify every rule pack with a licensed accountant in your jurisdiction\./);
});
test("shares and typed digits", () => {
  assert.equal(share(1n, 3n), 33.33); assert.equal(share(-1n, 3n), 0); assert.equal(share(1n, 0n), 0);
  assert.equal(toLatinDigits(" ١٢٥٠٫٥٠ "), "1250.50");
});
