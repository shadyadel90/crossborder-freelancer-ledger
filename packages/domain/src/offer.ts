import { type IsoDate, addDays } from "./calendar.ts";
import { parseRate, rateToString } from "./fx.ts";
import { type Currency, divideRounded } from "./money.ts";

/** Who publishes rates (ADR 0035): the currency all of theirs start from, and how many days one may be old. */
export const RATE_SOURCES = {
  ecb: { name: "European Central Bank", base: "EUR", days: 7, quarterly: false },
  treasury: { name: "US Treasury", base: "USD", days: 100, quarterly: true },
} as const;
export type RateSource = keyof typeof RATE_SOURCES;
/** How many `quote` one unit of the source's currency buys, as published. */
export interface PublishedRate { readonly source: RateSource; readonly quote: Currency; readonly day: IsoDate; readonly rate: string }
export interface RateOffer { readonly rate: string; readonly source: RateSource; readonly name: string; readonly day: IsoDate; readonly quarterly: boolean; /** The third currency it went through. */ readonly through: Currency | null }
export type NoOffer = "SAME_CURRENCY" | "NO_RATE" | "OUT_OF_RANGE";

/** The decimals a rate of an entry may have. */
const SCALE = 10;
/** Below this many digits the rounding would show in an amount. */
const FEWEST = 1_000n;

/**
 * The rate from one currency to another on a day, from what was published on or before it. The daily source comes first.
 * It is worked out with whole numbers and rounded once, half away from zero, to ten decimals.
 */
export function offerRate(from: Currency, to: Currency, day: IsoDate, published: readonly PublishedRate[]): RateOffer | NoOffer {
  if (from === to) return "SAME_CURRENCY";
  let none: NoOffer = "NO_RATE";
  for (const source of ["ecb", "treasury"] as const) {
    const { name, base, days, quarterly } = RATE_SOURCES[source], oldest = addDays(day, -days);
    const near = published.filter((p) => p.source === source && p.day <= day && p.day >= oldest).sort((a, b) => (a.day < b.day ? 1 : -1));
    const sides = [from, to].filter((c) => c !== base);
    // Both sides of a daily rate are of one day. A quarterly figure can be put right in between, for one currency alone, so each side takes its newest and the older day is named.
    const common = quarterly ? null : near.find((p) => sides.every((c) => near.some((q) => q.quote === c && q.day === p.day)))?.day;
    const used = sides.map((c) => near.find((p) => p.quote === c && (quarterly || p.day === common)));
    if (used.some((p) => !p)) continue;
    const of = (c: Currency) => (c === base ? { rateDigits: 1n, rateScale: 0 } : parseRate(used.find((p) => p!.quote === c)!.rate)), a = of(from), b = of(to);
    const digits = divideRounded(b.rateDigits * 10n ** BigInt(a.rateScale + SCALE), a.rateDigits * 10n ** BigInt(b.rateScale));
    if (digits < FEWEST || digits >= 10n ** BigInt(9 + SCALE)) { none = "OUT_OF_RANGE"; continue; }
    return { rate: rateToString({ rateDigits: digits, rateScale: SCALE }).replace(/\.?0+$/, ""), source, name, day: used.map((p) => p!.day).sort()[0]!, quarterly, through: sides.length === 2 ? base : null };
  }
  return none;
}
