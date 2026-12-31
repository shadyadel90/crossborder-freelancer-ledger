import type { Direction } from "./ledger.ts";
import type { IsoDate } from "./calendar.ts";
import type { Money } from "./money.ts";

/** What was read, or `hand` for an entry that somebody typed. */
export type PageKind = "hand" | "statement" | "receipt" | "payout";
export interface Seen { readonly date: IsoDate; readonly direction: Direction; readonly amount: Money; readonly home: Money; readonly page: string | null; readonly kind: PageKind }

/** Guesses to be tuned, from ADR 0025. The database holds the same three. */
export const SAME_PAYMENT = { days: 45, daysOnOneKind: 3, percent: 3, most: 3 } as const;

const daysApart = (a: IsoDate, b: IsoDate) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

function looksSame(a: Seen, b: Seen): boolean {
  const days = daysApart(a.date, b.date);
  if (a.direction !== b.direction || days > SAME_PAYMENT.days || (a.page !== null && a.page === b.page)) return false;
  if (a.amount.currency === b.amount.currency) return a.amount.minor === b.amount.minor && (a.kind !== b.kind || days <= SAME_PAYMENT.daysOnOneKind);
  const x = a.home.minor, y = b.home.minor;
  return a.kind !== b.kind && (x > y ? x - y : y - x) * 100n <= (x > y ? x : y) * BigInt(SAME_PAYMENT.percent);
}

/** The entries that a new one may repeat, nearest day first. Only a person can say whether it does. */
export const likelySame = <T extends Seen & { readonly entryId: string }>(entry: Seen, counting: readonly T[]): T[] =>
  counting.filter((e) => looksSame(entry, e))
    .sort((a, b) => daysApart(entry.date, a.date) - daysApart(entry.date, b.date) || (a.entryId < b.entryId ? -1 : 1)).slice(0, SAME_PAYMENT.most);
