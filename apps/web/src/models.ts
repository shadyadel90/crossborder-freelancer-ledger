import { type Currency, type FxSnapshot, type Money, type ProposedFields, parseDecimal, parseRate } from "@ledger/domain";
import { type EntryModel, type Income, type SameModel, figureIn } from "@ledger/ui";

/** Turns what the server sends into what the screens draw. Text becomes whole numbers here, and only here. */
interface Sent { amount: string; currency: Currency }
const moneyIn = (m: Sent): Money => parseDecimal(m.amount, m.currency);
/** Null when the year has no tax figure, so there is nothing to compare. */
export const changeIn = (m: Sent | null): Money | null => m && moneyIn(m);

export function fxIn(base: Currency, quote: Currency, f: { rate: string; source: string; isSample?: boolean; asOf?: string; capturedAt?: string }): FxSnapshot {
  return { id: "", base, quote, ...parseRate(f.rate), source: f.source, isSample: f.isSample ?? f.source === "SAMPLE", asOf: f.asOf ?? "", capturedAt: f.capturedAt ?? "" };
}
export function entryIn(e: any): EntryModel {
  return {
    entryId: e.entryId, date: e.date, description: e.description, direction: e.direction, amount: moneyIn(e.amount), home: moneyIn(e.home),
    fx: fxIn(e.amount.currency, e.home.currency, e.fx), fxReason: e.fx.reason ?? null, correctsEntryId: e.correctsEntryId, replaced: e.replaced, readBy: e.readBy, confirmedAt: e.confirmedAt, person: e.confirmedBy, check: e.check, voided: e.voided ?? null, another: Boolean(e.notSameAs),
  };
}
/** What the server says a payment may repeat. */
export const sameIn = (e: any): SameModel => ({ entryId: e.entryId, date: e.date, description: e.description, direction: e.direction, amount: moneyIn(e.amount), home: moneyIn(e.home), page: e.page?.fileName ?? null });
export function overviewIn(o: any) {
  const figure = figureIn(o.setAside), home = figure.answer.currency;
  const income: Income = { months: o.income.months, rows: o.income.rows.map((r: any) => ({
    currency: r.currency, original: parseDecimal(r.original, r.currency), home: parseDecimal(r.home, home), byMonth: r.byMonth.map((m: string) => parseDecimal(m, home)), waiting: r.waiting })) };
  return {
    figure, income,
    waiting: o.waiting.lines.map((l: any) => ({ docId: l.documentId as string, index: l.line as number, fields: l.fields as ProposedFields, checked: null })),
    waitingCount: o.waiting.count as number, unreadable: o.pages.unreadable as number, unread: o.pages.unread as number, questions: o.questions as number,
    conversions: o.conversions.map((e: any) => ({ entryId: e.entryId, date: e.date, direction: e.direction, amount: moneyIn(e.amount), home: moneyIn(e.home), fx: fxIn(e.amount.currency, home, e) })),
  };
}
