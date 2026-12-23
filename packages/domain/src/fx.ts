import { type Currency, type Money, MoneyError, divideRounded, exponentOf, money } from "./money.ts";

/**
 * The rate a conversion used, frozen at the moment it was used. The rate is an exact decimal
 * (digits / 10^scale), and says how many units of `quote` one unit of `base` buys.
 */
export interface FxSnapshot {
  readonly id: string;
  readonly base: Currency;
  readonly quote: Currency;
  readonly rateDigits: bigint;
  readonly rateScale: number;
  /** Who published the rate. Demo data uses "SAMPLE", never a real provider's name. */
  readonly source: string;
  readonly isSample: boolean;
  /** When the source says the rate applied. */
  readonly asOf: string;
  /** When this system stored it. */
  readonly capturedAt: string;
}

export function parseRate(text: string): { rateDigits: bigint; rateScale: number } {
  const match = /^(\d{1,9})(?:\.(\d{1,10}))?$/.exec(text);
  if (!match) throw new MoneyError(`Not a plain decimal rate: ${JSON.stringify(text)}`);
  const fraction = match[2] ?? "";
  const rateDigits = BigInt(match[1]! + fraction);
  if (rateDigits === 0n) throw new MoneyError("A rate must be above zero");
  return { rateDigits, rateScale: fraction.length };
}

export function rateToString(rate: Pick<FxSnapshot, "rateDigits" | "rateScale">): string {
  const digits = rate.rateDigits.toString().padStart(rate.rateScale + 1, "0");
  if (rate.rateScale === 0) return digits;
  return `${digits.slice(0, -rate.rateScale)}.${digits.slice(-rate.rateScale)}`;
}

/** What a bigint column holds. */
const LARGEST = 2n ** 63n - 1n;
/** One multiplication and one rounding, at the end. */
export function convert(amount: Money, fx: FxSnapshot): Money {
  if (amount.currency !== fx.base) {
    throw new MoneyError(`Snapshot ${fx.id} converts ${fx.base}, not ${amount.currency}`);
  }
  if (fx.rateDigits <= 0n) throw new MoneyError("A rate must be above zero");
  const numerator = amount.minor * fx.rateDigits * 10n ** BigInt(exponentOf(fx.quote));
  const denominator = 10n ** BigInt(exponentOf(fx.base) + fx.rateScale);
  const minor = divideRounded(numerator, denominator);
  if (minor > LARGEST) throw new MoneyError("The amount is larger than the ledger can hold");
  return money(minor, fx.quote);
}

/** Same-currency amounts still get a snapshot, so every entry has a uniform audit trail. */
export function identitySnapshot(currency: Currency, at: string): FxSnapshot {
  return {
    id: `identity-${currency}`, base: currency, quote: currency, rateDigits: 1n, rateScale: 0,
    source: "IDENTITY", isSample: false, asOf: at, capturedAt: at,
  };
}
