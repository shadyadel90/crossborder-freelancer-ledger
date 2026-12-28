import DECIMALS from "../rules/currencies.json" with { type: "json" };

/**
 * Money is an integer count of minor units plus an ISO 4217 code. No floats anywhere.
 *
 * Rounding rule used across the whole project: round half away from zero.
 * PostgreSQL's round(numeric) follows the same rule, so the database can recompute a
 * conversion and compare it with what the application stored.
 */
const EXPONENT: Readonly<Record<string, number>> = DECIMALS;

/** An ISO 4217 code. The list is a file (ADR 0039), so a code is checked when it arrives and not by the compiler. */
export type Currency = string;
export const CURRENCIES: readonly Currency[] = Object.keys(EXPONENT);

export interface Money {
  readonly minor: bigint;
  readonly currency: Currency;
}

export class MoneyError extends Error {
  override name = "MoneyError";
}

export function isCurrency(code: string): boolean {
  return Object.hasOwn(EXPONENT, code);
}

export function exponentOf(currency: Currency): number {
  const exponent = Object.hasOwn(EXPONENT, currency) ? EXPONENT[currency] : undefined;
  if (exponent === undefined) throw new MoneyError(`Unsupported currency: ${String(currency)}`);
  return exponent;
}

export function money(minor: bigint, currency: Currency): Money {
  if (!isCurrency(currency)) throw new MoneyError(`Unsupported currency: ${String(currency)}`);
  return { minor, currency };
}

export const zero = (currency: Currency): Money => money(0n, currency);

function sameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new MoneyError(`Cannot combine ${a.currency} with ${b.currency} without an FX snapshot`);
  }
}

export function add(a: Money, b: Money): Money {
  sameCurrency(a, b);
  return money(a.minor + b.minor, a.currency);
}

export function subtract(a: Money, b: Money): Money {
  sameCurrency(a, b);
  return money(a.minor - b.minor, a.currency);
}

export function sum(items: readonly Money[], currency: Currency): Money {
  return items.reduce(add, zero(currency));
}

/** Integer division, half away from zero. */
export function divideRounded(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new MoneyError("Division by zero");
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const q = (2n * n + d) / (2n * d);
  return negative ? -q : q;
}

/**
 * Parses a plain decimal string ("1234.50"). It refuses separators, signs in odd places and
 * more decimals than the currency has: a silent rounding here would hide a misread receipt.
 */
export function parseDecimal(text: string, currency: Currency): Money {
  const match = /^(-)?(\d{1,15})(?:\.(\d+))?$/.exec(text);
  if (!match) throw new MoneyError(`Not a plain decimal amount: ${JSON.stringify(text)}`);
  const exponent = exponentOf(currency);
  const fraction = match[3] ?? "";
  if (fraction.length > exponent) {
    throw new MoneyError(`${currency} has ${exponent} decimals, got ${fraction.length} in ${text}`);
  }
  const minor = BigInt(match[2]! + fraction.padEnd(exponent, "0"));
  return money(match[1] ? -minor : minor, currency);
}

/** The exact decimal string, with every decimal the currency has. */
export function toDecimal({ minor, currency }: Money): string {
  const exponent = exponentOf(currency);
  const digits = (minor < 0n ? -minor : minor).toString().padStart(exponent + 1, "0");
  const sign = minor < 0n ? "-" : "";
  if (exponent === 0) return sign + digits;
  return `${sign}${digits.slice(0, -exponent)}.${digits.slice(-exponent)}`;
}

/**
 * Splits a total over weights with the largest remainder method, so the parts always add up
 * to the total. Ties go to the earlier part, which keeps the result deterministic.
 */
export function allocate(total: Money, weights: readonly bigint[]): Money[] {
  if (weights.some((w) => w < 0n)) throw new MoneyError("Weights cannot be negative");
  const weightSum = weights.reduce((a, b) => a + b, 0n);
  if (weightSum === 0n) {
    if (total.minor === 0n) return weights.map(() => zero(total.currency));
    throw new MoneyError("Cannot allocate a non-zero total over zero weights");
  }
  const negative = total.minor < 0n;
  const absolute = negative ? -total.minor : total.minor;
  const parts = weights.map((w, index) => ({
    index,
    floor: (absolute * w) / weightSum,
    remainder: (absolute * w) % weightSum,
  }));
  let left = absolute - parts.reduce((a, p) => a + p.floor, 0n);
  const byRemainder = [...parts].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  for (const part of byRemainder) {
    if (left === 0n) break;
    part.floor += 1n;
    left -= 1n;
  }
  return parts.map((p) => money(negative ? -p.floor : p.floor, total.currency));
}
