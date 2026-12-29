import { type FxSnapshot, convert } from "./fx.ts";
import { type Currency, type Money, isCurrency, parseDecimal, sum } from "./money.ts";
import { type IsoDate, isIsoDate, taxYearOf } from "./calendar.ts";

export type Direction = "in" | "out";

/** What a model, or any other extractor, proposes. Strings only: nothing here is money yet. */
export interface ProposedFields {
  readonly date: string | null;
  readonly description: string;
  readonly direction: Direction | null;
  readonly amount: string | null;
  readonly currency: string | null;
}

export type Actor =
  | { readonly kind: "human"; readonly userId: string }
  | { readonly kind: "ai"; readonly provider: string }
  | { readonly kind: "system" };

/** Fields a named person has checked. The only input the engine accepts. */
export interface ConfirmedFields {
  readonly confirmationId: string;
  readonly confirmedBy: string;
  readonly confirmedAt: string;
  readonly date: IsoDate;
  readonly description: string;
  readonly direction: Direction;
  readonly amount: Money;
  /** Field names the person changed from what was proposed. */
  readonly edited: readonly string[];
}

export interface LockedEntry extends ConfirmedFields {
  readonly entryId: string;
  readonly lockedBy: string;
  readonly lockedAt: string;
  readonly fx: FxSnapshot;
  readonly home: Money;
  readonly correctsEntryId: string | null;
}

export class LedgerRefusal extends Error {
  override name = "LedgerRefusal";
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

function requireHuman(actor: Actor, act: string): string {
  if (actor.kind !== "human") {
    throw new LedgerRefusal("HUMAN_REQUIRED", `Only a signed-in person can ${act}`);
  }
  return actor.userId;
}

/** Turns checked strings into money. Any missing or malformed field stops here. */
export function confirmFields(
  actor: Actor, proposed: ProposedFields, submitted: ProposedFields, meta: { id: string; at: string; today?: IsoDate },
): ConfirmedFields {
  const confirmedBy = requireHuman(actor, "confirm fields");
  if (!submitted.date || !isIsoDate(submitted.date)) throw new LedgerRefusal("BAD_DATE", "A real date is needed");
  if (submitted.date > (meta.today ?? meta.at.slice(0, 10))) throw new LedgerRefusal("FUTURE_DATE", "The date is in the future");
  if (submitted.direction !== "in" && submitted.direction !== "out") {
    throw new LedgerRefusal("BAD_DIRECTION", "Say whether the money came in or went out");
  }
  if (!submitted.currency || !isCurrency(submitted.currency)) {
    throw new LedgerRefusal("BAD_CURRENCY", "Pick a supported currency");
  }
  let amount: Money;
  try {
    amount = parseDecimal(submitted.amount ?? "", submitted.currency);
  } catch (error) {
    throw new LedgerRefusal("BAD_AMOUNT", (error as Error).message);
  }
  if (amount.minor <= 0n) throw new LedgerRefusal("BAD_AMOUNT", "The amount must be above zero");
  const keys = ["date", "description", "direction", "amount", "currency"] as const;
  return {
    confirmationId: meta.id, confirmedBy, confirmedAt: meta.at,
    date: submitted.date, description: submitted.description.trim(), direction: submitted.direction, amount,
    edited: keys.filter((k) => proposed[k] !== submitted[k]),
  };
}

export function lockEntry(
  actor: Actor, confirmed: ConfirmedFields | null, fx: FxSnapshot, meta: { id: string; at: string },
  correctsEntryId: string | null = null,
): LockedEntry {
  const lockedBy = requireHuman(actor, "lock an entry");
  if (!confirmed) throw new LedgerRefusal("NOT_CONFIRMED", "Confirm the fields before locking");
  return Object.freeze({
    ...confirmed, entryId: meta.id, lockedBy, lockedAt: meta.at, fx,
    home: convert(confirmed.amount, fx), correctsEntryId,
  });
}

/** Append-only list. A correction is a new entry that points at the one it replaces. */
export class Ledger {
  readonly #entries: LockedEntry[] = [];

  append(entry: LockedEntry): void {
    if (this.#entries.some((e) => e.entryId === entry.entryId)) {
      throw new LedgerRefusal("ENTRY_EXISTS", "A locked entry cannot be replaced in place");
    }
    if (entry.correctsEntryId) {
      if (!this.#entries.some((e) => e.entryId === entry.correctsEntryId)) {
        throw new LedgerRefusal("NO_SUCH_ENTRY", "The entry being corrected does not exist");
      }
      if (this.#entries.some((e) => e.correctsEntryId === entry.correctsEntryId)) {
        throw new LedgerRefusal("ALREADY_CORRECTED", "Correct the newest version of this entry");
      }
    }
    this.#entries.push(entry);
  }

  get history(): readonly LockedEntry[] {
    return [...this.#entries];
  }

  /** Entries that count: everything no later entry has corrected. */
  get effective(): readonly LockedEntry[] {
    const superseded = new Set(this.#entries.map((e) => e.correctsEntryId));
    return this.#entries.filter((e) => !superseded.has(e.entryId));
  }

  totals(pack: { readonly currency: Currency; readonly taxYearStart: { readonly month: number; readonly day: number } }, taxYear: number): { receipts: Money; expenses: Money } {
    const inYear = this.effective.filter((e) => taxYearOf(pack, e.date) === taxYear);
    const total = (d: Direction) => sum(inYear.filter((e) => e.direction === d).map((e) => e.home), pack.currency);
    return { receipts: total("in"), expenses: total("out") };
  }
}
