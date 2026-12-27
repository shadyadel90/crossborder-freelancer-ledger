import type { Currency } from "./money.ts";

/** The three countries of the sample people and of the first packs. A person can be in any country of `rules/countries.json`. */
export type CountryCode = "EG" | "GB" | "US";

export const DISCLAIMER =
  "Estimates only. NOT licensed tax, legal, or accounting advice. Verify every rule pack with a licensed accountant in your jurisdiction.";

/** Something a pack relies on, with where it was read and how sure we are. */
export interface Citation {
  readonly title: string;
  readonly publisher: string;
  readonly url: string;
  readonly checkedOn: string;
  readonly supports: string;
}

export interface Band {
  /** Taxable profit from which this band starts, in whole units of the home currency. */
  readonly fromUnits: bigint;
  readonly basisPoints: bigint;
}

/**
 * A bucket applies marginal bands to yearly profit. A flat rate is one band from zero.
 * Every rate in this repository is an illustration, and the type says so.
 */
export interface BucketRule {
  readonly id: string;
  readonly labelKey: string;
  readonly concept: string;
  readonly bands: readonly Band[];
  readonly rateStatus: "ILLUSTRATIVE_NOT_OFFICIAL";
}

export type DeadlineKind = "file" | "pay" | "register" | "report" | "receive";

export interface DeadlineRule {
  readonly id: string;
  readonly labelKey: string;
  readonly kind: DeadlineKind;
  readonly month: number;
  readonly day: number;
  /** Years after the calendar year in which the tax year starts. */
  readonly yearOffset: 0 | 1 | 2;
  /** Only the US pack moves dates, past weekends and past the holidays it names. */
  readonly weekend: "keep" | "next-weekday";
  readonly appliesWhen: string;
  readonly confidence: "confirmed" | "unconfirmed";
  readonly citation: number;
}

/** A holiday that can move a date: the nth weekday of a month, or a fixed day that is kept on the nearest weekday. */
export type HolidayRule = { readonly name: string; readonly month: number; readonly citation: number } & ({ readonly day: number } | { readonly weekday: number; readonly nth: number });

/** Something worth knowing that the arithmetic does not use. */
export interface PackNote { readonly text: string; readonly citation: number }

export interface RulePack {
  readonly id: string;
  readonly version: string;
  readonly country: CountryCode;
  readonly homeCurrency: Currency;
  readonly timeZone: string;
  readonly status: "ILLUSTRATIVE_DEMO_ONLY";
  readonly disclaimer: typeof DISCLAIMER;
  /** First day of the tax year. */
  readonly taxYearStart: { readonly month: number; readonly day: number };
  readonly buckets: readonly BucketRule[];
  readonly deadlines: readonly DeadlineRule[];
  readonly holidays?: readonly HolidayRule[];
  readonly notes: readonly PackNote[];
  readonly citations: readonly Citation[];
  readonly notConfirmed: readonly string[];
}

export class RulePackError extends Error {
  override name = "RulePackError";
}

/** Refuses a malformed pack at load time, before it can touch any amount. */
export function validatePack(pack: RulePack): RulePack {
  const fail = (why: string): never => {
    throw new RulePackError(`${pack.id}@${pack.version}: ${why}`);
  };
  if (pack.status !== "ILLUSTRATIVE_DEMO_ONLY") fail("status must say it is a demo");
  if (pack.disclaimer !== DISCLAIMER) fail("disclaimer is missing or altered");
  if (pack.buckets.length === 0) fail("needs at least one bucket");
  if (new Set(pack.buckets.map((b) => b.id)).size !== pack.buckets.length) fail("duplicate bucket id");
  for (const bucket of pack.buckets) {
    if (bucket.rateStatus !== "ILLUSTRATIVE_NOT_OFFICIAL") fail(`${bucket.id}: rate status missing`);
    if (bucket.bands[0]?.fromUnits !== 0n) fail(`${bucket.id}: the first band must start at zero`);
    bucket.bands.forEach((band, i) => {
      const previous = bucket.bands[i - 1];
      if (previous && band.fromUnits <= previous.fromUnits) fail(`${bucket.id}: bands must rise`);
      if (band.basisPoints < 0n || band.basisPoints > 10_000n) fail(`${bucket.id}: rate out of range`);
    });
  }
  const highest = pack.buckets.reduce(
    (total, b) => total + b.bands.reduce((max, x) => (x.basisPoints > max ? x.basisPoints : max), 0n), 0n);
  if (highest > 10_000n) fail("buckets together could take more than all of the income");
  for (const d of pack.deadlines) {
    if (!pack.citations[d.citation]) fail(`${d.id}: no citation`);
  }
  for (const n of [...pack.notes, ...(pack.holidays ?? [])]) if (!pack.citations[n.citation]) fail("a note or a holiday has no citation");
  return pack;
}
