import { type DateRule, type Deadline, reminderTimes, upcomingDeadlines } from "../calendar.ts";
import { type Money, exponentOf, subtract, toDecimal, zero } from "../money.ts";
import { DISCLAIMER } from "../rule-pack.ts";
import { type NoFigure, type TaxChoice, figureOf, schemeOf } from "./engine.ts";
import type { Bucket, Level, NotCounted, RuleDeadline, Rules, Source, Suggestion, Words } from "./format.ts";

/** What an app is told about a year. The server, the demo and the sample on a phone all answer with these, so a screen has one shape to draw. */
export interface Totals { readonly receipts: Money; readonly expenses: Money; readonly used: number }

/** A phone app from before the rule files has words for these keys only. A newer one reads `name`. */
const OLD_BUCKETS: Readonly<Record<string, string>> = {
  "EG income-tax": "bucket.eg.income", "GB income-tax": "bucket.gb.income", "GB national-insurance": "bucket.gb.ni",
  "US self-employment-tax": "bucket.us.se", "US income-tax": "bucket.us.federal",
};
const OLD_KINDS: Readonly<Record<Bucket["kind"], string>> = { income: "bucket.eg.income", social: "bucket.eg.social", other: "over.aside" };
const OLD_DATES: Readonly<Record<string, string>> = {
  "EG annual-return": "deadline.eg.return", "GB register": "deadline.gb.register", "GB online-return": "deadline.gb.return", "GB second-payment-on-account": "deadline.gb.poa",
  "GB mtd-q1": "deadline.gb.mtd", "GB mtd-q2": "deadline.gb.mtd", "GB mtd-q3": "deadline.gb.mtd", "GB mtd-q4": "deadline.gb.mtd",
  "US estimate-q1": "deadline.us.estimated", "US estimate-q2": "deadline.us.estimated", "US estimate-q3": "deadline.us.estimated", "US estimate-q4": "deadline.us.estimated",
  "US 1099-nec": "deadline.us.1099", "US annual-return": "deadline.us.return",
};

export interface BucketOut { id: string; labelKey: string; name: Words; amount: string; bands: { from: string; to: string | null; inBand: string; basisPoints: number }[] }
export interface SetAsideOut {
  disclaimer: string; pack: { id: string; version: string }; taxYear: number; taxYearStart: { month: number; day: number }; currency: string; entries: number;
  receipts: string; expenses: string; profit: string;
  /** Text zero when `figure` is false, because an older phone app needs a number. Such a zero is never "no tax". */
  setAside: string; yours: string; buckets: BucketOut[];
  figure: boolean; why: NoFigure | null; level: Level;
  /** The year the rules are for, when they are not those of `taxYear`. */ borrowed: number | null;
  /** The day the oldest source behind the figure was read. */ readOn: string | null;
  scheme: string | null; schemes: { id: string; name: Words; when: Words | null; receiptsUpTo: string | null }[];
  /** The person's own percentage, in hundredths of a percent. */ own: number | null;
  notCounted: Words[];
  /** Set when the last entry of this year was made with another version. `setAside` is null when that version cannot be worked out any more. */
  was: { version: string; setAside: string | null } | null;
}

export const versionOf = (rules: Rules) => `${rules.country}-${rules.taxYear} ${rules.version}`;

/** `noted` is the version written down with the last entry, and `kept` are the rules of that version where they still exist. */
export function setAsideOut(rules: Rules, taxYear: number, t: Totals, choice: TaxChoice, noted: string | null = null, kept: Rules | null = null): SetAsideOut {
  const { worked, why } = figureOf(rules, choice, t.receipts, t.expenses), own = choice.own !== null, scheme = own ? null : schemeOf(rules, choice), profit = subtract(t.receipts, t.expenses);
  const read = scheme?.buckets.flatMap((b) => b.cite).map((n) => rules.sources[n]!.checkedOn).sort()[0] ?? null;
  const before = kept && figureOf(kept, choice, t.receipts, t.expenses).worked;
  return {
    disclaimer: DISCLAIMER, pack: { id: `${rules.country}-${rules.taxYear}`, version: rules.version }, taxYear, taxYearStart: rules.taxYearStart, currency: rules.currency, entries: t.used,
    receipts: toDecimal(t.receipts), expenses: toDecimal(t.expenses), profit: toDecimal(profit),
    setAside: toDecimal(worked?.total ?? zero(rules.currency)), yours: toDecimal(worked?.yours ?? profit),
    buckets: (worked?.buckets ?? []).map((b) => ({
      id: b.bucketId, labelKey: own ? "over.aside" : OLD_BUCKETS[`${rules.country} ${b.bucketId}`] ?? OLD_KINDS[scheme!.buckets.find((x) => x.id === b.bucketId)!.kind], name: b.name, amount: toDecimal(b.amount),
      bands: b.bands.map((x) => ({ from: toDecimal(x.from), to: x.to && toDecimal(x.to), inBand: toDecimal(x.inBand), basisPoints: Number(x.basisPoints) })),
    })),
    figure: worked !== null, why, level: rules.level, borrowed: rules.taxYear === taxYear ? null : rules.taxYear, readOn: read,
    scheme: scheme?.id ?? null, schemes: rules.schemes.map((s) => ({ id: s.id, name: s.name, when: s.when, receiptsUpTo: s.receiptsUpTo === null ? null : String(s.receiptsUpTo) })),
    own: own ? Number(choice.own) : null, notCounted: rules.notCounted.map(({ en, ar }: NotCounted) => ({ en, ar })),
    was: own || rules.level === "basic" || noted === null || noted === versionOf(rules) ? null : { version: noted, setAside: before ? toDecimal(before.total) : null },
  };
}

export interface SuggestionOut { id: string; text: Words; /** Something the app does not know, asked and never assumed. */ ask: Words | null; source: Source; away: boolean }
/** Whether what came in this year fits the condition. The limits are in whole units of the home currency. */
function holds(c: Suggestion["if"], receipts: Money): boolean {
  const at = (n: bigint) => n * 10n ** BigInt(exponentOf(receipts.currency)), n = receipts.minor;
  return (c.receiptsUnder === undefined || n < at(c.receiptsUnder)) && (c.receiptsUpTo === undefined || n <= at(c.receiptsUpTo)) && (c.receiptsFrom === undefined || n >= at(c.receiptsFrom)) && (c.receiptsOver === undefined || n > at(c.receiptsOver));
}
/** The suggestions of the file that fit this year, in its order (ADR 0036). */
export const suggestionsOut = (rules: Rules, receipts: Money, away: ReadonlySet<string>): SuggestionOut[] =>
  rules.suggestions.filter((s) => holds(s.if, receipts)).map(({ id, text, ask, cite }) => ({ id, text, ask, source: rules.sources[cite]!, away: away.has(id) }));

export interface DeadlineOut {
  id: string; labelKey: string; kind: RuleDeadline["kind"]; name: Words; when: Words; taxYear: number; date: string; movedFrom: string | null; appliesWhen: string;
  /** Unconfirmed when the source speaks of an earlier year than the duty. */ confidence: "confirmed" | "unconfirmed"; source: Source; reminders: { days: number; at: string }[];
}
/** The dates that are still to come. Each tax year is asked for its own rules. */
export function deadlinesOut(rules: Rules, today: string, rulesOf: (taxYear: number) => Rules = () => rules): DeadlineOut[] {
  return upcomingDeadlines(rules, today, rulesOf).map((d: Deadline<RuleDeadline & DateRule>) => {
    const { rule } = d, source = rulesOf(d.taxYear).sources[rule.cite]!;
    return {
      id: rule.id, labelKey: OLD_DATES[`${rules.country} ${rule.id}`] ?? "cal.title", kind: rule.kind, name: rule.name, when: rule.when, taxYear: d.taxYear, date: d.date, movedFrom: d.movedFrom, appliesWhen: rule.when.en,
      confidence: source.taxYear >= d.taxYear ? "confirmed" : "unconfirmed", source, reminders: reminderTimes(d, rules),
    };
  });
}
