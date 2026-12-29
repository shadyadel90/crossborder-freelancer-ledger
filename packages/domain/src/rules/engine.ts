import { type Currency, type Money, MoneyError, allocate, divideRounded, exponentOf, money, subtract } from "../money.ts";
import type { BandLine, BucketAmount, SetAside } from "../set-aside.ts";
import { type Bucket, type RateTable, type Rules, RulesError, type Scheme, type Words, onCurve } from "./format.ts";

export interface WorkedBucket extends BucketAmount {
  readonly name: Words;
  /** What the rates were applied to. Rounded for the screen, never used further. */
  readonly taxable: Money;
}
export interface WorkedOut extends Omit<SetAside, "buckets"> {
  /** Null when the person gave a percentage of their own. */
  readonly schemeId: string | null;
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
const atLeast = (n: bigint, least: bigint) => (n > least ? n : least), atLeastZero = (n: bigint) => atLeast(n, 0n);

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
  if (isClosed(scheme, receipts)) {
    throw new RulesError(`${id}@${rules.version}: ${schemeId} is closed above ${scheme.receiptsUpTo} ${currency} of receipts`);
  }
  const profit = subtract(receipts, expenses);
  const done = new Map<string, bigint>();

  const exact = scheme.buckets.map((b) => {
    const start = b.of !== null ? done.get(b.of)! : atLeastZero(b.base === "profit" ? profit.minor : receipts.minor) * SCALE;
    const starts = (b.receiptsOver === null || receipts.minor * SCALE > b.receiptsOver * unit)
      && (b.profitFrom === null || profit.minor * SCALE >= b.profitFrom * unit);
    let taxable = 0n, amount = 0n, bands: BandLine[] = [];
    if (starts) {
      taxable = percentOf(start, b.share) - b.deduct * unit;
      for (const m of b.minus) taxable -= percentOf(done.get(m.bucket)!, m.share);
      taxable = atLeastZero(taxable);
      if (b.tables) {
        const table = pick(b.tables, taxable, unit), lines = applyTable(table, taxable, unit, currency), fixed = table.add > 0n && receipts.minor > 0n;
        amount = lines.amount + (fixed ? table.add * unit / 100n : 0n);
        // An amount that is only fixed has no rate to show.
        bands = table.add > 0n && table.bands.every((x) => x.rate === 0n) ? [] : lines.bands;
        const most = b.atMostShare === null ? null : percentOf(taxable, b.atMostShare);
        if (most !== null && amount > most) {
          amount = most;
          // The screen shows the share that counted, not the bands it replaced.
          const all = money(divideRounded(taxable, SCALE), currency);
          bands = [{ from: money(0n, currency), to: null, inBand: all, basisPoints: b.atMostShare! }];
        }
        const above = b.atMostAbove === null ? null : atLeastZero(taxable - b.atMostAbove * unit);
        if (above !== null && amount > above) {
          amount = above;
          const shown = (n: bigint) => money(divideRounded(n, SCALE), currency), edge = shown(b.atMostAbove! * unit);
          bands = [{ from: money(0n, currency), to: edge, inBand: shown(taxable - above), basisPoints: 0n }, { from: edge, to: null, inBand: shown(above), basisPoints: 10_000n }];
        }
      } else amount = applyCurve(b, taxable, unit);
      amount -= b.credit * unit;
      for (const c of b.creditOf) amount -= percentOf(done.get(c.bucket)!, c.share);
      amount = atLeastZero(amount);
      // A minimum on receipts is due in a losing year too. One on profit is not.
      if (start > 0n && amount < b.minimum * unit) amount = b.minimum * unit;
      if (b.minimumWith && start > 0n) amount = atLeast(amount, b.minimumWith.amount * unit - b.minimumWith.buckets.reduce((t, x) => t + done.get(x)!, 0n));
      if (b.maximum !== null && amount > b.maximum * unit) amount = b.maximum * unit;
    }
    done.set(b.id, amount);
    return { b, taxable, amount, bands };
  });

  // One rounding for the total, then the parts are cut from it, so they always agree.
  const paid = exact.filter((x) => !x.b.aside), total = money(divideRounded(paid.reduce((t, x) => t + x.amount, 0n), SCALE), currency);
  const parts = allocate(total, paid.map((x) => x.amount));
  return {
    packId: id, packVersion: rules.version, schemeId, receipts, expenses, profit, total,
    buckets: paid.map((x, i) => ({
      bucketId: x.b.id, labelKey: x.b.id, name: x.b.name, amount: parts[i]!,
      taxable: money(divideRounded(x.taxable, SCALE), currency), bands: x.bands,
    })),
    yours: subtract(profit, total),
  };
}

/** What a person chose for a tax year. Neither means the first scheme of the country. */
export interface TaxChoice { readonly schemeId: string | null; readonly own: bigint | null }
export const NO_CHOICE: TaxChoice = { schemeId: null, own: null };
/** NO_RULES: nobody has read this country's rules. CLOSED: the scheme does not take receipts this high. CHOOSE: the law has one way for some people and another for others, and the person has not said which. */
export type NoFigure = "NO_RULES" | "CLOSED" | "CHOOSE";
export type Figure = { readonly worked: WorkedOut; readonly why: null } | { readonly worked: null; readonly why: NoFigure };

/** A percentage as a person types it, in hundredths of a percent. Null when it is not one. */
export function percentIn(text: string): bigint | null {
  const m = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(text.trim()), n = m ? BigInt(m[1]! + (m[2] ?? "").padEnd(2, "0")) : null;
  return n !== null && n <= 10_000n ? n : null;
}

export const OWN_NAME: Words = { en: "Your own percentage", ar: "النسبة التي حددتها" };
/** The scheme that counts: the one chosen while the file still has it, else the first, unless the file says that the person has to choose. */
export const schemeOf = (rules: Rules, choice: TaxChoice) => rules.schemes.find((s) => s.id === choice.schemeId) ?? (rules.choose ? null : rules.schemes[0] ?? null);

/** The one way to a figure, for the server, the demo and the sample on a phone. When there is none it says why, and never gives zero. */
export function figureOf(rules: Rules, choice: TaxChoice, receipts: Money, expenses: Money): Figure {
  if (choice.own !== null) return { worked: ownShare(rules, choice.own, receipts, expenses), why: null };
  const scheme = schemeOf(rules, choice);
  if (!scheme) return { worked: null, why: rules.choose ? "CHOOSE" : "NO_RULES" };
  if (isClosed(scheme, receipts)) return { worked: null, why: "CLOSED" };
  return { worked: workOut(rules, scheme.id, receipts, expenses), why: null };
}
const isClosed = (scheme: Scheme, receipts: Money) => scheme.receiptsUpTo !== null && receipts.minor > scheme.receiptsUpTo * 10n ** BigInt(exponentOf(receipts.currency));

/** A percentage of profit that the person gave (ADR 0033). */
function ownShare(rules: Rules, own: bigint, receipts: Money, expenses: Money): WorkedOut {
  const { currency } = rules, profit = subtract(receipts, expenses), taxable = money(atLeastZero(profit.minor), currency);
  const total = money(divideRounded(taxable.minor * own, 10_000n), currency);
  return {
    packId: `${rules.country}-${rules.taxYear}`, packVersion: rules.version, schemeId: null, receipts, expenses, profit, total,
    buckets: [{ bucketId: "own", labelKey: "own", name: OWN_NAME, amount: total, taxable, bands: [{ from: money(0n, currency), to: null, inBand: taxable, basisPoints: own }] }],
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
