import { ExtractionGateway, type GatewayResult, MockProvider } from "@ledger/ai";
import {
  type ConfirmedFields, type CountryCode, type FxSnapshot, Ledger, LedgerRefusal, type LockedEntry, type Money, PACKS, type ProposedFields,
  calculateSetAside, confirmFields, identitySnapshot, lockEntry, parseRate, subtract, taxYearOf,
} from "@ledger/domain";
import { REGION_OF } from "@ledger/files";
import { DEMO_NOW, DEMO_TODAY, HISTORY, sampleRate } from "./data.ts";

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
  readonly #gateway = new ExtractionGateway({ providers: [new MockProvider()] });
  #next = 1;

  constructor(country: CountryCode) {
    this.country = country;
    for (const fields of HISTORY[country]) {
      const at = `${fields.date}T09:00:00.000Z`;
      this.ledger.append(lockEntry(PERSON, confirmFields(PERSON, fields, fields, { id: this.id("c"), at: DEMO_NOW }), this.snapshot(fields, at), { id: this.id("e"), at }));
    }
  }
  get pack() { return PACKS[this.country]; }
  get scope() { return { tenantId: "demo", regionId: REGION_OF[this.country], countryCode: this.country }; }
  id(prefix: string): string { return `${prefix}-${this.country.toLowerCase()}-${String(this.#next++).padStart(4, "0")}`; }

  /** False when these exact bytes are already in this workspace. */
  accept(sha256: string): boolean {
    if (this.#digests.has(sha256)) return false;
    this.#digests.add(sha256);
    return true;
  }

  snapshot(fields: Pick<ProposedFields, "currency" | "date">, capturedAt = DEMO_NOW): FxSnapshot {
    const home = this.pack.homeCurrency as "EGP" | "GBP" | "USD";
    if (fields.currency === home) return identitySnapshot(home, capturedAt);
    const { rate, asOf } = sampleRate(home, fields.currency as never, fields.date!);
    return { id: this.id("fx"), base: fields.currency as never, quote: home, ...parseRate(rate), source: "SAMPLE", isSample: true, asOf, capturedAt };
  }

  async read(id: string, text: string): Promise<Reading> {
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
      line.error = null;
    } catch (error) {
      if (!(error instanceof LedgerRefusal)) throw error;
      line.error = error.code;
    }
  }
  /** What locking this line would do. Pure: nothing is stored. */
  preview(line: Line): { entry: LockedEntry; effect: Money | null } {
    const entry = lockEntry(PERSON, line.confirmed, this.snapshotFor(line), { id: "preview", at: DEMO_NOW });
    const year = taxYearOf(this.pack, entry.date);
    const before = this.ledger.totals(this.pack, year);
    const after = { ...before };
    const key = entry.direction === "in" ? "receipts" : "expenses";
    after[key] = { ...before[key], minor: before[key].minor + entry.home.minor };
    const total = (t: typeof before) => calculateSetAside(this.pack, t.receipts, t.expenses).total;
    return { entry, effect: year === this.taxYear ? subtract(total(after), total(before)) : null };
  }
  readonly #held = new WeakMap<ConfirmedFields, FxSnapshot>();
  snapshotFor(line: Line): FxSnapshot {
    const c = line.confirmed;
    if (!c) return identitySnapshot(this.pack.homeCurrency, DEMO_NOW); // lockEntry refuses before it is used
    let fx = this.#held.get(c);
    if (!fx) this.#held.set(c, fx = this.snapshot({ currency: c.amount.currency, date: c.date }));
    return fx;
  }
  lock(line: Line): void {
    line.entry = lockEntry(PERSON, line.confirmed, this.snapshotFor(line), { id: this.id("e"), at: DEMO_NOW });
    this.ledger.append(line.entry);
    this.readBy.set(line.entry.entryId, "offline-mock");
  }
  correct(entry: LockedEntry, amount: string): void {
    const old: ProposedFields = { date: entry.date, description: entry.description, direction: entry.direction, amount: null, currency: entry.amount.currency };
    const confirmed = confirmFields(PERSON, old, { ...old, amount }, { id: this.id("c"), at: DEMO_NOW });
    // The rate belongs to the day of the entry, so a correction keeps it.
    this.ledger.append(lockEntry(PERSON, confirmed, entry.fx, { id: this.id("e"), at: DEMO_NOW }, entry.entryId));
  }
  get taxYear(): number { return taxYearOf(this.pack, DEMO_TODAY); }
  setAside() {
    const { receipts, expenses } = this.ledger.totals(this.pack, this.taxYear);
    return calculateSetAside(this.pack, receipts, expenses);
  }
}

/** Runs a rule that should refuse, and returns the code it refused with. */
export function refusal(run: () => unknown): string {
  try { run(); } catch (error) { if (error instanceof LedgerRefusal) return error.code; throw error; }
  throw new Error("The rule let this through");
}
