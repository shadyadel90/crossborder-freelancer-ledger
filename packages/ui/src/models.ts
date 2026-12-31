import type { TraceStep } from "@ledger/ai";
import { type Currency, type FxSnapshot, type Money, type ProposedFields, parseDecimal } from "@ledger/domain";
import type { DeadlineOut, Rules, SetAsideOut, Words } from "@ledger/domain/rules/browser";

/** What the screens draw. The demo fills these from memory, the web app from the server. */
export interface Checked { date: string; description: string; direction: "in" | "out"; amount: Money }
export interface Landing { fx: FxSnapshot; home: Money; /** Change to this year's set-aside, or null when it changes nothing or is not known. */ effect: Money | null }

export interface LineModel {
  /** Unique on the page. Used in element ids. */
  key: string; index: number;
  proposed: ProposedFields; draft: ProposedFields;
  /** The refusal of the last try, as a code. */
  error: string | null;
  checked: Checked | null;
  landing: Landing | null;
  /** Set while the person still has to give a rate. The demo has sample rates and never asks. */
  rate?: RateDraft | null;
  locked: boolean;
  /** The person asked for the fields, though nothing is missing. */
  editing?: boolean;
  /** Entries that count and look like this payment. While they are here, that is the one question on the screen. */
  same?: readonly SameModel[] | null;
  /** It corrects an entry that is in the ledger, and is not a new one. */
  fixes?: boolean;
  /** Closed as a payment that was in the ledger already. */
  repeats?: boolean;
  /** Where the amount is printed: the line of the text, from zero. */
  source?: number | null;
}
export interface SameModel extends Checked { entryId: string; home: Money; /** The name of its page, or null when it was typed. */ page: string | null }
export interface RateDraft { base: Currency; quote: Currency; rate: string; source: string; asOf: string; reason: string | null; error: string | null }

export interface EntryModel extends Checked {
  entryId: string; home: Money; fx: FxSnapshot; fxReason?: string | null;
  correctsEntryId: string | null; replaced: boolean;
  /** Taken out by the owner. It is also `replaced`. */ voided?: { reason: string } | null; /** It looked like another entry, and the person said it is not. */ another?: boolean;
  readBy: string | null; confirmedAt: string; /** Who confirmed it. The demo has one nameless person. */ person?: string | null;
  /** What the accountant said about it, newest first and only one. */ check?: { state: "checked" | "question"; note: string; by: string | null; at: string } | null;
}
export interface WaitingModel { docId: string; index: number; fields: ProposedFields; checked: Checked | null; /** The page, as the person knows it. */ name?: string }
export interface IncomeRow { currency: Currency; original: Money; home: Money; byMonth: Money[]; waiting: number[] }
export interface Income { months: string[]; rows: IncomeRow[] }
export interface ReadingModel { text: string; flags: readonly { line: number; rule: string }[]; trace: readonly TraceStep[]; lines: readonly LineModel[]; /** The line on the screen. */ at?: number | null; /** Set aside for the year, shown once every line is in the ledger. */ total?: Money | null }

/** One year of figures. `total` is null when there is no figure, and then nothing on a screen may look like a sum of zero. */
export interface FigureModel {
  answer: SetAsideOut;
  receipts: Money; expenses: Money; profit: Money; total: Money | null; yours: Money;
  buckets: { name: Words; amount: Money; bands: { from: Money; to: Money | null; inBand: Money; basisPoints: number }[] }[];
  was: Money | null;
}
/** Text becomes whole numbers here, once, for the demo and for the web app. */
export function figureIn(answer: SetAsideOut): FigureModel {
  const m = (text: string): Money => parseDecimal(text, answer.currency);
  return {
    answer, receipts: m(answer.receipts), expenses: m(answer.expenses), profit: m(answer.profit), total: answer.figure ? m(answer.setAside) : null, yours: m(answer.yours),
    buckets: answer.buckets.map((b) => ({ name: b.name, amount: m(b.amount), bands: b.bands.map((x) => ({ from: m(x.from), to: x.to === null ? null : m(x.to), inBand: m(x.inBand), basisPoints: x.basisPoints })) })),
    was: answer.was?.setAside == null ? null : m(answer.was.setAside),
  };
}
/** The part of a rule file that a screen shows as it is. */
export type RuleNotes = Pick<Rules, "sources" | "open">;
export interface DatesModel { today: string; now: string; taxYearStart: Rules["taxYearStart"]; deadlines: readonly DeadlineOut[] }
