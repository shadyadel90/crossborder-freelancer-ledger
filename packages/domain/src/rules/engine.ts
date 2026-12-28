import { type Currency, type Money, MoneyError, allocate, divideRounded, exponentOf, money, subtract } from "../money.ts";
import type { BandLine, BucketAmount, SetAside } from "../set-aside.ts";
import { type Bucket, type RateTable, type Rules, RulesError, type Words, onCurve } from "./format.ts";

export interface WorkedBucket extends BucketAmount {
  readonly name: Words;
  /** What the rates were applied to. Rounded for the screen, never used further. */
  readonly taxable: Money;
}
export interface WorkedOut extends Omit<SetAside, "buckets"> {
  readonly schemeId: string;
  readonly buckets: readonly WorkedBucket[];
}

/** Parts of a minor unit. Four percentages of two decimals in a row stay exact. */
const SCALE = 10n ** 16n;

const percentOf = (amount: bigint, basisPoints: bigint): bigint => {
  const product = amount * basisPoints;
  // The validator refuses a chain this long. If one ever got through, no figure is better than a cut one.
  if (product % 10_000n !== 0n) throw new MoneyError("The scale is too small for this rule");
  return product / 10_000n;
};
const atLeastZero = (n: bigint) => (n > 0n ? n : 0n);

/** Everything the engine holds is in 10^16 parts of a minor unit. */
export function workOut(rules: Rules, schemeId: string, receipts: Money, expenses: Money): WorkedOut {
  const { currency } = rules, id = `${rules.country}-${rules.taxYear}`;
  const scheme = rules.schemes.find((s) => s.id === schemeId);
  if (!scheme) throw new RulesError(`${id}@${rules.version}: there is no scheme ${schemeId}`);
  for (const m of [receipts, expenses]) {
    if (m.currency !== currency) throw new MoneyError(`${id} works in ${currency}, got ${m.currency}`);
    if (m.minor < 0n) throw new MoneyError("Receipts and expenses are entered as positive totals");
  }
  const unit = 10n ** BigInt(exponentOf(currency)) * SCALE;
  if (scheme.receiptsUpTo !== null && receipts.minor * SCALE > scheme.receiptsUpTo * unit) {
    throw new RulesError(`${id}@${rules.version}: ${schemeId} is closed above ${scheme.receiptsUpTo} ${currency} of receipts`);
  }
  const profit = subtract(receipts, expenses);
  const done = new Map<string, bigint>();

  const exact = scheme.buckets.map((b) => {
    const start = atLeastZero(b.base === "profit" ? profit.minor : receipts.minor) * SCALE;
    const starts = b.receiptsOver === null || receipts.minor * SCALE > b.receiptsOver * unit;
    let taxable = 0n, amount = 0n, bands: BandLine[] = [];
    if (starts) {
      taxable = percentOf(start, b.share) - b.deduct * unit;
      for (const m of b.minus) taxable -= percentOf(done.get(m.bucket)!, m.share);
      taxable = atLeastZero(taxable);
      if (b.tables) {
        const lines = applyTable(pick(b.tables, taxable, unit), taxable, unit, currency);
        amount = lines.amount; bands = lines.bands;
      } else amount = applyCurve(b, taxable, unit);
      amount = atLeastZero(amount - b.credit * unit);
      if (profit.minor > 0n && amount < b.minimum * unit) amount = b.minimum * unit;
      if (b.maximum !== null && amount > b.maximum * unit) amount = b.maximum * unit;
    }
    done.set(b.id, amount);
    return { b, taxable, amount, bands };
  });

  // One rounding for the total, then the parts are cut from it, so they always agree.
  const total = money(divideRounded(exact.reduce((t, x) => t + x.amount, 0n), SCALE), currency);
  const parts = allocate(total, exact.map((x) => x.amount));
  return {
    packId: id, packVersion: rules.version, schemeId, receipts, expenses, profit, total,
    buckets: exact.map((x, i) => ({
      bucketId: x.b.id, labelKey: x.b.id, name: x.b.name, amount: parts[i]!,
      taxable: money(divideRounded(x.taxable, SCALE), currency), bands: x.bands,
    })),
    yours: subtract(profit, total),
  };
}

function pick(tables: readonly RateTable[], taxable: bigint, unit: bigint): RateTable {
  return tables.find((t) => t.upTo !== null ? taxable <= t.upTo * unit : t.under !== null ? taxable < t.under * unit : true)!;
}

function applyTable(table: RateTable, taxable: bigint, unit: bigint, currency: Currency): { amount: bigint; bands: BandLine[] } {
  const shown = (n: bigint) => money(divideRounded(n, SCALE), currency);
  let amount = 0n;
  const bands = table.bands.map((band, i): BandLine => {
    const from = band.from * unit, next = table.bands[i + 1], to = next ? next.from * unit : null;
    const inBand = atLeastZero((to === null || taxable < to ? taxable : to) - from);
    amount += percentOf(inBand, band.rate);
    return { from: shown(from), to: to === null ? null : shown(to), inBand: shown(inBand), basisPoints: band.rate };
  });
  return { amount, bands };
}

function applyCurve(b: Bucket, taxable: bigint, unit: bigint): bigint {
  const amount = taxable / unit;
  // A zone begins one unit after its start: at the start itself the zone before still holds.
  const zone = b.curve!.findLast((z) => z.from < amount);
  return zone ? onCurve(zone, amount) * unit : 0n;
}
