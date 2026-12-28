import { ExtractionGateway, type GatewayResult, MockProvider } from "@ledger/ai";
import {
  type ConfirmedFields, type CountryCode, type Currency, type FxSnapshot, Ledger, LedgerRefusal, type LockedEntry, type Money, type ProposedFields,
  add, confirmFields, identitySnapshot, isCurrency, isIsoDate, lockEntry, parseRate, subtract, taxYearOf, taxYearRange, zero,
} from "@ledger/domain";
import { type Figure, NO_CHOICE, type SetAsideOut, type TaxChoice, figureOf, setAsideOut } from "@ledger/domain/rules/browser";
import type { Income, IncomeRow } from "@ledger/ui";
import { HISTORY, hasSampleRate, sampleRate } from "../../../evals/story.ts";
import { DEMO_NOW, DEMO_TODAY } from "./data.ts";
import { REGIONS, RULES } from "./rules.ts";

export interface Line { draft: ProposedFields; proposed: ProposedFields; confirmed: ConfirmedFields | null; entry: LockedEntry | null; error: string | null }
export interface Reading { result: GatewayResult; lines: Line[]; text: string }

export const PERSON = { kind: "human", userId: "demo-person" } as const;
export const MODEL = { kind: "ai", provider: "offline-mock" } as const;

/** One country's workspace. It calls the same confirm, lock and arithmetic code as the server. */
export class Workspace {
  readonly country: CountryCode;
  readonly ledger = new Ledger();
  readonly readings = new Map<string, Reading>();
  readonly readBy = new Map<string, string>();
  readonly #digests = new Set<string>();
  spent = 0n;
  /** How the tax of the year is counted. The server keeps this in the database. */
  choice: TaxChoice = NO_CHOICE;
  readonly #gateway = new ExtractionGateway({ providers: [new MockProvider()] });
  #next = 1;

  constructor(country: CountryCode) {
    this.country = country;
    for (const fields of HISTORY[country]) {
      const at = `${fields.date}T09:00:00.000Z`;
      this.ledger.append(lockEntry(PERSON, confirmFields(PERSON, fields, fields, { id: this.id("c"), at: DEMO_NOW }), this.snapshot(fields, at), { id: this.id("e"), at }));
    }
  }
  get rules() { return RULES[this.country]; }
  get scope() { return { tenantId: "demo", regionId: REGIONS[this.country], countryCode: this.country }; }
  id(prefix: string): string { return `${prefix}-${this.country.toLowerCase()}-${String(this.#next++).padStart(4, "0")}`; }

  /** False when these exact bytes are already in this workspace. */
  accept(sha256: string): boolean {
    if (this.#digests.has(sha256)) return false;
    this.#digests.add(sha256);
    return true;
  }

  snapshot(fields: Pick<ProposedFields, "currency" | "date">, capturedAt = DEMO_NOW): FxSnapshot {
    const home = this.rules.currency as "EGP" | "GBP" | "USD";
    if (fields.currency === home) return identitySnapshot(home, capturedAt);
    if (!hasSampleRate(home, fields.currency!)) throw new LedgerRefusal("NO_SAMPLE", "The sample has no rate for this currency");
    const { rate, asOf } = sampleRate(home, fields.currency as never, fields.date!);
    return { id: this.id("fx"), base: fields.currency as never, quote: home, ...parseRate(rate), source: "SAMPLE", isSample: true, asOf, capturedAt };
  }

  /** A page with a line in the ledger is not read again: its other lines would come back as new ones. */
  isSettled(id: string): boolean { return this.readings.get(id)?.lines.some((l) => l.entry) ?? false; }
  async read(id: string, text: string): Promise<Reading> {
    if (this.isSettled(id)) return this.readings.get(id)!;
    const result = await this.#gateway.extract(this.scope, text);
    this.spent += result.costMicroUsd;
    const reading: Reading = { result, text, lines: (result.extraction?.lines ?? []).map((l) => {
      const { date, description, direction, amount, currency } = l;
      const fields = { date, description, direction, amount, currency };
      return { draft: { ...fields }, proposed: fields, confirmed: null, entry: null, error: null };
    }) };
    this.readings.set(id, reading);
    return reading;
  }

  confirm(line: Line): void {
    try {
      line.confirmed = confirmFields(PERSON, line.proposed, line.draft, { id: this.id("c"), at: DEMO_NOW });
      this.snapshotFor(line);
      line.error = null;
    } catch (error) {
      if (!(error instanceof LedgerRefusal)) throw error;
      line.error = error.code; line.confirmed = null;
    }
  }
  /** What locking this line would do. Pure: nothing is stored. */
  preview(line: Line): { entry: LockedEntry; effect: Money | null } {
    const entry = lockEntry(PERSON, line.confirmed, this.snapshotFor(line), { id: "preview", at: DEMO_NOW });
    const year = taxYearOf(this.rules, entry.date);
    const before = this.ledger.totals(this.rules, year);
    const after = { ...before };
    const key = entry.direction === "in" ? "receipts" : "expenses";
    after[key] = { ...before[key], minor: before[key].minor + entry.home.minor };
    const total = (t: typeof before) => figureOf(this.rules, this.choice, t.receipts, t.expenses).worked?.total, was = total(before), is = total(after);
    return { entry, effect: year === this.taxYear && was && is ? subtract(is, was) : null };
  }
  readonly #held = new WeakMap<ConfirmedFields, FxSnapshot>();
  snapshotFor(line: Line): FxSnapshot {
    const c = line.confirmed;
    if (!c) return identitySnapshot(this.rules.currency, DEMO_NOW); // lockEntry refuses before it is used
    let fx = this.#held.get(c);
    if (!fx) this.#held.set(c, fx = this.snapshot({ currency: c.amount.currency, date: c.date }));
    return fx;
  }
  lock(line: Line): void {
    line.entry = lockEntry(PERSON, line.confirmed, this.snapshotFor(line), { id: this.id("e"), at: DEMO_NOW });
    this.ledger.append(line.entry);
    this.readBy.set(line.entry.entryId, "offline-mock");
  }
  /** Lines that were read and are not in the ledger yet, oldest document first. */
  waiting(): { docId: string; index: number; line: Line }[] {
    return [...this.readings].flatMap(([docId, r]) => r.lines.map((line, index) => ({ docId, index, line })).filter((x) => !x.line.entry));
  }
  /** Money in for the current tax year, by the currency it arrived in and by month. Locked entries only. */
  income(): Income {
    const { start } = taxYearRange(this.rules, this.taxYear), home = this.rules.currency;
    const first = Number(start.slice(0, 4)) * 12 + Number(start.slice(5, 7)) - 1;
    // The UK year starts on the 6th, so its first days sit in the month before the next one starts.
    const slot = (date: string) => Math.min(11, Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 - first);
    const months = Array.from({ length: 12 }, (_, i) => `${Math.floor((first + i) / 12)}-${String(((first + i) % 12) + 1).padStart(2, "0")}-01`);
    const rows = new Map<Currency, IncomeRow>();
    const row = (c: Currency) => {
      if (!rows.has(c)) rows.set(c, { currency: c, original: zero(c), home: zero(home), byMonth: months.map(() => zero(home)), waiting: months.map(() => 0) });
      return rows.get(c)!;
    };
    for (const e of this.ledger.effective) {
      if (e.direction !== "in" || taxYearOf(this.rules, e.date) !== this.taxYear) continue;
      const r = row(e.amount.currency), i = slot(e.date);
      r.original = add(r.original, e.amount); r.home = add(r.home, e.home); r.byMonth[i] = add(r.byMonth[i]!, e.home);
    }
    // A waiting line only leaves a mark. Its amount is not used, because nobody has confirmed it.
    for (const { line: { draft: d } } of this.waiting()) {
      if (d.direction !== "in" || !d.date || !isIsoDate(d.date) || d.date > DEMO_TODAY || !d.currency || !isCurrency(d.currency) || taxYearOf(this.rules, d.date) !== this.taxYear) continue;
      row(d.currency).waiting[slot(d.date)]!++;
    }
    return { months, rows: [...rows.values()].sort((a, b) => (a.home.minor === b.home.minor ? a.currency.localeCompare(b.currency) : a.home.minor > b.home.minor ? -1 : 1)) };
  }
  correct(entry: LockedEntry, amount: string): void {
    const old: ProposedFields = { date: entry.date, description: entry.description, direction: entry.direction, amount: null, currency: entry.amount.currency };
    const confirmed = confirmFields(PERSON, old, { ...old, amount }, { id: this.id("c"), at: DEMO_NOW });
    // The rate belongs to the day of the entry, so a correction keeps it.
    this.ledger.append(lockEntry(PERSON, confirmed, entry.fx, { id: this.id("e"), at: DEMO_NOW }, entry.entryId));
  }
  get taxYear(): number { return taxYearOf(this.rules, DEMO_TODAY); }
  figure(): Figure {
    const { receipts, expenses } = this.ledger.totals(this.rules, this.taxYear);
    return figureOf(this.rules, this.choice, receipts, expenses);
  }
  /** What the server would answer about a year. */
  answer(taxYear = this.taxYear): SetAsideOut {
    const used = this.ledger.effective.filter((e) => taxYearOf(this.rules, e.date) === taxYear).length;
    return setAsideOut(this.rules, taxYear, { ...this.ledger.totals(this.rules, taxYear), used }, this.choice);
  }
}

/** Runs a rule that should refuse, and returns the code it refused with. */
export function refusal(run: () => unknown): string {
  try { run(); } catch (error) { if (error instanceof LedgerRefusal) return error.code; throw error; }
  throw new Error("The rule let this through");
}
