import { type CountryCode, type Currency, type FxSnapshot, type Money, PACKS, type ProposedFields, calculateSetAside, parseDecimal, parseRate, toDecimal, upcomingDeadlines } from "@ledger/domain";
import type { EntryModel, Income } from "@ledger/ui";

/** Turns what the server sends into what the screens draw. Text becomes whole numbers here, and only here. */
interface Sent { amount: string; currency: Currency }
const moneyIn = (m: Sent): Money => parseDecimal(m.amount, m.currency);
const negative = (text: string, c: Currency): Money => (text.startsWith("-") ? { minor: -parseDecimal(text.slice(1), c).minor, currency: c } : parseDecimal(text, c));
export const changeIn = (m: Sent): Money => negative(m.amount, m.currency);

export function fxIn(base: Currency, quote: Currency, f: { rate: string; source: string; isSample?: boolean; asOf?: string; capturedAt?: string }): FxSnapshot {
  return { id: "", base, quote, ...parseRate(f.rate), source: f.source, isSample: f.isSample ?? f.source === "SAMPLE", asOf: f.asOf ?? "", capturedAt: f.capturedAt ?? "" };
}
export function entryIn(e: any): EntryModel {
  return {
    entryId: e.entryId, date: e.date, description: e.description, direction: e.direction, amount: moneyIn(e.amount), home: moneyIn(e.home),
    fx: fxIn(e.amount.currency, e.home.currency, e.fx), fxReason: e.fx.reason ?? null, correctsEntryId: e.correctsEntryId, replaced: e.replaced, readBy: e.readBy, confirmedAt: e.confirmedAt, person: e.confirmedBy, check: e.check,
  };
}
export function setAsideIn(country: CountryCode, s: any) {
  const pack = PACKS[country], c = pack.homeCurrency;
  const setAside = calculateSetAside(pack, parseDecimal(s.receipts, c), parseDecimal(s.expenses, c));
  // The same rules run on both sides. If they ever disagree, no figure is better than two.
  if (toDecimal(setAside.total) !== s.setAside) throw new Error("The set-aside of this page and of the server differ");
  return { pack, setAside, taxYear: s.taxYear as number, used: s.entries as number };
}
export function overviewIn(country: CountryCode, o: any) {
  const { pack, setAside, taxYear } = setAsideIn(country, o.setAside), home = pack.homeCurrency;
  const income: Income = { months: o.income.months, rows: o.income.rows.map((r: any) => ({
    currency: r.currency, original: parseDecimal(r.original, r.currency), home: parseDecimal(r.home, home), byMonth: r.byMonth.map((m: string) => parseDecimal(m, home)), waiting: r.waiting })) };
  return {
    pack, setAside, taxYear, income, today: o.today as string, deadlines: upcomingDeadlines(pack, o.today).slice(0, 3),
    waiting: o.waiting.lines.map((l: any) => ({ docId: l.documentId as string, index: l.line as number, fields: l.fields as ProposedFields, checked: null })),
    waitingCount: o.waiting.count as number, unreadable: o.pages.unreadable as number, unread: o.pages.unread as number, questions: o.questions as number,
    conversions: o.conversions.map((e: any) => ({ entryId: e.entryId, date: e.date, direction: e.direction, amount: moneyIn(e.amount), home: moneyIn(e.home), fx: fxIn(e.amount.currency, home, e) })),
  };
}
