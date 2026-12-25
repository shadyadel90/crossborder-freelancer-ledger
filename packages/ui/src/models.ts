import type { TraceStep } from "@ledger/ai";
import type { Currency, FxSnapshot, Money, ProposedFields } from "@ledger/domain";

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
  /** Where the amount is printed: the line of the text, from zero. */
  source?: number | null;
}
export interface RateDraft { base: Currency; quote: Currency; rate: string; source: string; asOf: string; reason: string | null; error: string | null }

export interface EntryModel extends Checked {
  entryId: string; home: Money; fx: FxSnapshot; fxReason?: string | null;
  correctsEntryId: string | null; replaced: boolean;
  readBy: string | null; confirmedAt: string; /** Who confirmed it. The demo has one nameless person. */ person?: string | null;
  /** What the accountant said about it, newest first and only one. */ check?: { state: "checked" | "question"; note: string; by: string | null; at: string } | null;
}
export interface WaitingModel { docId: string; index: number; fields: ProposedFields; checked: Checked | null; /** The page, as the person knows it. */ name?: string }
export interface IncomeRow { currency: Currency; original: Money; home: Money; byMonth: Money[]; waiting: number[] }
export interface Income { months: string[]; rows: IncomeRow[] }
export interface ReadingModel { text: string; flags: readonly { line: number; rule: string }[]; trace: readonly TraceStep[]; lines: readonly LineModel[]; /** The line on the screen. */ at?: number | null; /** Set aside for the year, shown once every line is in the ledger. */ total?: Money | null }
