import {
  type Currency, type Money, MoneyError, add, allocate, divideRounded, money, subtract, zero, exponentOf,
} from "./money.ts";
import type { BucketRule, RulePack } from "./rule-pack.ts";

export interface BandLine {
  readonly from: Money;
  readonly to: Money | null;
  readonly inBand: Money;
  readonly basisPoints: bigint;
}

export interface BucketAmount {
  readonly bucketId: string;
  readonly labelKey: string;
  readonly amount: Money;
  readonly bands: readonly BandLine[];
}

export interface SetAside {
  readonly packId: string;
  readonly packVersion: string;
  readonly receipts: Money;
  readonly expenses: Money;
  readonly profit: Money;
  readonly total: Money;
  readonly buckets: readonly BucketAmount[];
  /** Receipts minus expenses minus the set-aside. */
  readonly yours: Money;
}

const BP = 10_000n;

function bandLines(rule: BucketRule, profitMinor: bigint, currency: Currency): BandLine[] {
  const unit = 10n ** BigInt(exponentOf(currency));
  const lines: BandLine[] = [];
  rule.bands.forEach((band, i) => {
    const from = band.fromUnits * unit;
    const next = rule.bands[i + 1];
    const to = next ? next.fromUnits * unit : null;
    const top = to === null || profitMinor < to ? profitMinor : to;
    const inBand = top > from ? top - from : 0n;
    lines.push({
      from: money(from, currency), to: to === null ? null : money(to, currency),
      inBand: money(inBand, currency), basisPoints: band.basisPoints,
    });
  });
  return lines;
}

/**
 * Yearly set-aside for confirmed totals. Buckets are summed exactly (in ten-thousandths of a
 * minor unit), rounded once, and the rounded total is then allocated back over the buckets.
 * Rounding each bucket on its own could make the parts disagree with the total by a unit.
 */
export function calculateSetAside(pack: RulePack, receipts: Money, expenses: Money): SetAside {
  const currency = pack.homeCurrency;
  for (const m of [receipts, expenses]) {
    if (m.currency !== currency) throw new MoneyError(`${pack.id} works in ${currency}, got ${m.currency}`);
    if (m.minor < 0n) throw new MoneyError("Receipts and expenses are entered as positive totals");
  }
  const profit = subtract(receipts, expenses);
  const taxable = profit.minor > 0n ? profit.minor : 0n;
  const exact = pack.buckets.map((rule) => {
    const bands = bandLines(rule, taxable, currency);
    return { rule, bands, scaled: bands.reduce((t, b) => t + b.inBand.minor * b.basisPoints, 0n) };
  });
  const scaledTotal = exact.reduce((t, b) => t + b.scaled, 0n);
  const total = money(divideRounded(scaledTotal, BP), currency);
  const parts = total.minor === 0n
    ? exact.map(() => zero(currency))
    : allocate(total, exact.map((b) => b.scaled));
  return {
    packId: pack.id, packVersion: pack.version, receipts, expenses, profit, total,
    buckets: exact.map((b, i) => ({
      bucketId: b.rule.id, labelKey: b.rule.labelKey, amount: parts[i]!, bands: b.bands,
    })),
    yours: subtract(profit, total),
  };
}

/** What one more receipt adds to the set-aside, given the year so far. */
export function marginalSetAside(pack: RulePack, before: { receipts: Money; expenses: Money }, receipt: Money): Money {
  const old = calculateSetAside(pack, before.receipts, before.expenses);
  const now = calculateSetAside(pack, add(before.receipts, receipt), before.expenses);
  return subtract(now.total, old.total);
}
