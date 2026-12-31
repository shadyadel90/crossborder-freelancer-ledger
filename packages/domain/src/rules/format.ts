import { isIsoDate } from "../calendar.ts";
import { type Currency, isCurrency } from "../money.ts";
import { DISCLAIMER, type DeadlineKind } from "../rule-pack.ts";

/** Runs in a browser too, so nothing here may import from node. */

export type Level = "official" | "estimate" | "basic";
export interface Words { readonly en: string; readonly ar: string }

/** Percent as whole hundredths of a percent: 22.5 is 2250n. */
export type BasisPoints = bigint;

export interface RateBand { readonly from: bigint; readonly rate: BasisPoints }
/** Bands for a taxable amount up to and including `upTo`, or strictly below `under`. Neither means no limit. `add` is a fixed yearly amount on top, in hundredths of a unit, due as soon as there are receipts. */
export interface RateTable { readonly upTo: bigint | null; readonly under: bigint | null; readonly bands: readonly RateBand[]; readonly add: bigint }
/** Whole units above `from`, in ten-thousandths, are y. `square`, `line` and `plus` are held times CURVE_SCALE. */
export interface CurveZone { readonly from: bigint; readonly square: bigint; readonly line: bigint; readonly plus: bigint }
export const CURVE_SCALE = 10n ** 8n;

export interface Bucket {
  readonly id: string;
  /** Worked out only for the buckets after it, such as a credit that shrinks. Never paid, never shown. */
  readonly aside: boolean;
  readonly kind: "income" | "social" | "other";
  readonly name: Words;
  /** `bucket` starts from what the earlier bucket named in `of` came to: a tax on a tax. */
  readonly base: "profit" | "receipts" | "bucket";
  readonly of: string | null;
  readonly share: BasisPoints;
  readonly deduct: bigint;
  readonly minus: readonly { readonly bucket: string; readonly share: BasisPoints }[];
  readonly tables: readonly RateTable[] | null;
  readonly curve: readonly CurveZone[] | null;
  /** The tables never take more than this share of the taxable amount. */
  readonly atMostShare: BasisPoints | null;
  /** The amount is never more than what the taxable amount is above this. A relief that lets a tax start softly. */
  readonly atMostAbove: bigint | null;
  readonly credit: bigint;
  /** Shares of earlier buckets taken off the tax itself, and not off what is taxed. */
  readonly creditOf: readonly { readonly bucket: string; readonly share: BasisPoints }[];
  readonly minimum: bigint;
  readonly maximum: bigint | null;
  /** Earlier buckets that share one minimum with this one. What is missing is added here. */
  readonly minimumWith: { readonly buckets: readonly string[]; readonly amount: bigint } | null;
  readonly receiptsOver: bigint | null;
  /** The bucket starts only at this profit. */
  readonly profitFrom: bigint | null;
  readonly cite: readonly number[];
}
export interface Scheme {
  readonly id: string;
  readonly name: Words;
  readonly when: Words | null;
  /** The scheme is closed above these receipts, and gives no figure there. */
  readonly receiptsUpTo: bigint | null;
  /** The law itself has a step where one more unit of profit leaves less. */
  readonly steps: boolean;
  readonly buckets: readonly Bucket[];
}
/** `most` marks something most freelancers pay. It keeps a country from being called official. */
export interface NotCounted extends Words { readonly most: boolean }
export interface RuleDeadline {
  readonly id: string;
  readonly kind: DeadlineKind;
  readonly month: number;
  readonly day: number;
  readonly yearOffset: 0 | 1 | 2;
  readonly weekend: "keep" | "next-weekday";
  readonly name: Words;
  readonly when: Words;
  readonly cite: number;
}
/** A day that a `next-weekday` date also moves past: the nth weekday of a month, or a fixed day kept on the nearest weekday. */
export type RuleHoliday = { readonly name: Words; readonly month: number; readonly cite: number } & ({ readonly day: number } | { readonly weekday: number; readonly nth: number });
export interface Suggestion {
  readonly id: string;
  /** All of them must hold. An empty condition always holds. */
  readonly if: { readonly receiptsUnder?: bigint; readonly receiptsUpTo?: bigint; readonly receiptsFrom?: bigint; readonly receiptsOver?: bigint };
  readonly text: Words;
  readonly ask: Words | null;
  readonly cite: number;
}
export interface Source {
  readonly title: string;
  readonly publisher: string;
  /** The authority's own page, or the text of the law itself. */
  readonly official: boolean;
  /** The tax year the source was read for. */
  readonly taxYear: number;
  readonly url: string;
  readonly checkedOn: string;
  readonly supports: string;
}
/** Worked out by hand from the source. Amounts are decimal text in the home currency. */
export interface Example { readonly scheme: string; readonly receipts: string; readonly expenses: string; readonly expect: Readonly<Record<string, string>> }

export interface Rules {
  readonly country: string;
  readonly taxYear: number;
  readonly version: string;
  readonly level: Level;
  readonly currency: Currency;
  readonly timeZone: string;
  readonly taxYearStart: { readonly month: number; readonly day: number };
  readonly disclaimer: typeof DISCLAIMER;
  readonly schemes: readonly Scheme[];
  /** Which scheme applies depends on who the person is, so none is taken for granted. */
  readonly choose: boolean;
  readonly notCounted: readonly NotCounted[];
  readonly deadlines: readonly RuleDeadline[];
  readonly holidays: readonly RuleHoliday[];
  readonly suggestions: readonly Suggestion[];
  readonly sources: readonly Source[];
  readonly open: readonly Words[];
  readonly examples: readonly Example[];
}

export class RulesError extends Error {
  override name = "RulesError";
}

type Bag = Record<string, unknown>;
const HUNDRED = 10_000n;

/** The rate of one table for a whole amount, times 10,000. */
const flat = (table: RateTable, amount: bigint) => table.bands.reduce((t, b, i) => {
  const next = table.bands[i + 1]?.from ?? amount, top = amount < next ? amount : next;
  return top > b.from ? t + (top - b.from) * b.rate : t;
}, table.add * 100n);

/** One zone for a whole amount, cut down to whole units. */
export const onCurve = (z: CurveZone, amount: bigint): bigint => {
  const y = amount - z.from;
  return (z.square * y * y + z.line * y * 10_000n + z.plus * CURVE_SCALE) / (CURVE_SCALE * CURVE_SCALE);
};

/** Turns one file into rules, or says what is wrong with it. ADR 0031 has the reasons. */
export function readRules(json: unknown): Rules {
  let label = "rules";
  const fail = (place: string, why: string): never => { throw new RulesError(`${label}, ${place}: ${why}`); };

  // A line we do not know is a mistake: a misspelled limit must not be dropped without a word.
  const bag = (v: unknown, place: string, need: readonly string[], may: readonly string[] = []): Bag => {
    if (typeof v !== "object" || v === null || Array.isArray(v)) return fail(place, "must be an object");
    for (const k of need) if (!Object.hasOwn(v, k)) fail(place, `${k} is missing`);
    for (const k of Object.keys(v)) if (!need.includes(k) && !may.includes(k)) fail(place, `does not know "${k}"`);
    return v as Bag;
  };
  const list = (v: unknown, place: string): unknown[] => Array.isArray(v) ? v : fail(place, "must be a list");
  const text = (v: unknown, place: string): string => typeof v === "string" && v.trim() !== "" ? v : fail(place, "needs text");
  const words = (v: unknown, place: string): Words => {
    const w = bag(v, place, ["en", "ar"]);
    return { en: text(w.en, `${place}.en`), ar: text(w.ar, `${place}.ar`) };
  };
  const whole = (v: unknown, place: string, low = 0, high = Number.MAX_SAFE_INTEGER): number =>
    typeof v === "number" && Number.isSafeInteger(v) && v >= low && v <= high ? v : fail(place, `must be a whole number from ${low} to ${high}`);
  const units = (v: unknown, place: string) => BigInt(whole(v, place));
  const unitsOr = <T>(v: unknown, place: string, other: T): bigint | T => v === undefined || v === null ? other : units(v, place);
  const oneOf = <T extends string>(v: unknown, place: string, all: readonly T[]): T => all.includes(v as T) ? v as T : fail(place, `must be one of ${all.join(", ")}`);
  const yes = (v: unknown, place: string): boolean => typeof v === "boolean" ? v : fail(place, "must be true or false");
  const percent = (v: unknown, place: string): BasisPoints => {
    const m = typeof v === "string" ? /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(v) : null;
    if (!m) return fail(place, "a percentage is text with at most two decimals");
    const bp = BigInt(m[1]! + (m[2] ?? "").padEnd(2, "0"));
    return bp <= HUNDRED ? bp : fail(place, "a rate must be from 0 to 100 percent");
  };
  const cents = (v: unknown, place: string): bigint => {
    const m = typeof v === "string" ? /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(v) : null;
    return m ? BigInt(m[1]! + (m[2] ?? "").padEnd(2, "0")) : fail(place, "a fixed amount is text with at most two decimals");
  };
  const factor = (v: unknown, place: string): bigint => {
    const m = typeof v === "string" ? /^(\d{1,12})(?:\.(\d{1,8}))?$/.exec(v) : null;
    return m ? BigInt(m[1]! + (m[2] ?? "").padEnd(8, "0")) : fail(place, "a curve factor is text with at most eight decimals");
  };
  const day = (v: unknown, place: string) => {
    const d = v as Bag, month = whole(d.month, `${place}.month`, 1, 12), dd = whole(d.day, `${place}.day`, 1, 31);
    // 2023 is no leap year: 29 February would not exist in most years.
    if (!isIsoDate(`2023-${String(month).padStart(2, "0")}-${String(dd).padStart(2, "0")}`)) fail(place, "is not a day of every year");
    return { month, day: dd };
  };
  const unique = (ids: readonly string[], place: string) => { if (new Set(ids).size !== ids.length) fail(place, "has the same id twice"); };

  const head = json as Bag | null;
  if (typeof head === "object" && head !== null) label = `${String(head.country)}-${String(head.taxYear)}@${String(head.version)}`;

  // Only a signature in the database can say this (ADR 0037).
  const claim = (v: unknown, place: string): void => {
    if (typeof v === "string" && /\breviewed\b/i.test(v)) fail(place, "a file cannot say it was reviewed");
    if (typeof v !== "object" || v === null) return;
    for (const [k, x] of Object.entries(v)) {
      const here = place === "file" ? k : `${place}.${k}`;
      if (/review|signed/i.test(k)) fail(here, "a file cannot say it was reviewed");
      claim(x, here);
    }
  };
  claim(json, "file");

  const f = bag(json, "file", ["country", "taxYear", "version", "level", "currency", "timeZone", "taxYearStart", "schemes", "notCounted", "deadlines", "suggestions", "sources", "open", "examples"], ["holidays", "choose"]);
  const country = text(f.country, "country"), taxYear = whole(f.taxYear, "taxYear", 2000, 2100), version = text(f.version, "version");
  if (!/^[A-Z]{2}$/.test(country)) fail("country", "must be two capital letters");
  if (!new RegExp(`^${taxYear}\\.[1-9]\\d*$`).test(version)) fail("version", `must look like ${taxYear}.1`);
  const said = oneOf(f.level, "level", ["official", "estimate", "basic"]);
  const code = text(f.currency, "currency");
  const currency: Currency = isCurrency(code) ? code : fail("currency", `${code} is not supported`);
  const timeZone = text(f.timeZone, "timeZone");
  try { new Intl.DateTimeFormat("en", { timeZone }); } catch { fail("timeZone", `${timeZone} is unknown`); }
  const taxYearStart = day(bag(f.taxYearStart, "taxYearStart", ["month", "day"]), "taxYearStart");

  const sources = list(f.sources, "sources").map((v, i): Source => {
    const at = `sources[${i}]`, s = bag(v, at, ["title", "publisher", "official", "taxYear", "url", "checkedOn", "supports"]);
    const url = text(s.url, `${at}.url`), checkedOn = text(s.checkedOn, `${at}.checkedOn`);
    if (!url.startsWith("https://") || !isAddress(url)) fail(`${at}.url`, "needs an https address");
    if (!isIsoDate(checkedOn)) fail(`${at}.checkedOn`, "needs the date it was read");
    return {
      title: text(s.title, `${at}.title`), publisher: text(s.publisher, `${at}.publisher`), official: yes(s.official, `${at}.official`),
      taxYear: whole(s.taxYear, `${at}.taxYear`, 2000, 2100), url, checkedOn, supports: text(s.supports, `${at}.supports`),
    };
  });
  const cited = (v: unknown, place: string): number => {
    const n = whole(v, place);
    return sources[n] ? n : fail(place, `source ${n} is not in the file`);
  };

  const table = (v: unknown, at: string): RateTable => {
    const t = bag(v, at, ["bands"], ["upTo", "under", "add"]);
    const upTo = unitsOr(t.upTo, `${at}.upTo`, null), under = unitsOr(t.under, `${at}.under`, null);
    if (upTo !== null && under !== null) fail(at, "has two limits");
    const bands = list(t.bands, `${at}.bands`).map((b, i): RateBand => {
      const pair = list(b, `${at}.bands[${i}]`);
      if (pair.length !== 2) fail(`${at}.bands[${i}]`, "is a start and a rate");
      return { from: units(pair[0], `${at}.bands[${i}]`), rate: percent(pair[1], `${at}.bands[${i}]`) };
    });
    if (bands[0]?.from !== 0n) fail(`${at}.bands`, "the first band must start at zero");
    bands.forEach((b, i) => { if (i > 0 && b.from <= bands[i - 1]!.from) fail(`${at}.bands[${i}]`, "bands must rise"); });
    const limit = upTo ?? under;
    if (limit !== null && bands.at(-1)!.from >= limit) fail(`${at}.bands`, "a band starts above the limit of its table");
    return { upTo, under, bands, add: t.add === undefined ? 0n : cents(t.add, `${at}.add`) };
  };
  const tablesOf = (v: unknown, at: string, steps: boolean): { tables: RateTable[]; stepped: boolean } => {
    const tables = list(v, at).map((t, i) => table(t, `${at}[${i}]`));
    if (tables.length === 0) fail(at, "needs a table");
    let stepped = false;
    tables.forEach((t, i) => {
      const limit = t.upTo ?? t.under, next = tables[i + 1];
      if (!next) { if (limit !== null) fail(`${at}[${i}]`, "the last table must have no limit"); return; }
      if (limit === null) return fail(`${at}[${i}]`, "only the last table may have no limit");
      const after = next.upTo ?? next.under;
      if (after !== null && after <= limit) fail(`${at}[${i + 1}]`, "table limits must rise");
      const before = flat(t, limit), then = flat(next, limit);
      if (then < before) fail(`${at}[${i + 1}]`, "a higher amount would pay less");
      if (then > before) { stepped = true; if (!steps) fail(`${at}[${i + 1}]`, "the figure jumps here, and the scheme does not say steps"); }
    });
    return { tables, stepped };
  };
  const curveOf = (v: unknown, at: string): CurveZone[] => {
    const zones = list(v, at).map((z, i): CurveZone => {
      const p = `${at}[${i}]`, b = bag(z, p, ["from", "square", "line", "plus"]);
      return { from: units(b.from, `${p}.from`), square: factor(b.square, `${p}.square`), line: factor(b.line, `${p}.line`), plus: factor(b.plus, `${p}.plus`) };
    });
    if (zones[0]?.from !== 0n) fail(at, "the first zone must start at zero");
    zones.forEach((z, i) => {
      const last = zones[i - 1];
      if (last && z.from <= last.from) fail(`${at}[${i}]`, "zones must rise");
      // The law cuts to whole units, so two zones may meet one unit apart and no more.
      if (last) { const gap = onCurve(z, z.from) - onCurve(last, z.from); if (gap > 1n || gap < -1n) fail(`${at}[${i}]`, "does not meet the zone before it"); }
      if (!zones[i + 1] && z.square !== 0n) fail(`${at}[${i}]`, "the last zone must be a straight line");
    });
    return zones;
  };
  /** The highest rate on the next unit, in basis points, rounded up. */
  const steepest = (b: Pick<Bucket, "tables" | "curve">): bigint => {
    let top = 0n;
    for (const t of b.tables ?? []) for (const x of t.bands) if (x.rate > top) top = x.rate;
    (b.curve ?? []).forEach((z, i, all) => {
      const y = (all[i + 1]?.from ?? z.from) - z.from, slope = 2n * z.square * y + z.line * 10_000n;
      const bp = (slope + CURVE_SCALE * 10_000n - 1n) / (CURVE_SCALE * 10_000n);
      if (bp > top) top = bp;
    });
    return top;
  };

  const schemes = list(f.schemes, "schemes").map((v, si): Scheme => {
    const at = `schemes[${si}]`, s = bag(v, at, ["id", "name", "when", "buckets"], ["steps", "receiptsUpTo"]);
    const steps = s.steps === undefined ? false : yes(s.steps, `${at}.steps`);
    let stepped = false, highest = 0n;
    // Percentages multiplied in a row before the rounding, per bucket. The engine's scale holds four.
    const chain = new Map<string, number>(), slopes = new Map<string, bigint>();
    const buckets = list(s.buckets, `${at}.buckets`).map((bv, bi): Bucket => {
      const p = `${at}.buckets[${bi}]`;
      const b = bag(bv, p, ["id", "kind", "name", "base"], ["aside", "of", "share", "deduct", "minus", "tables", "curve", "atMostShare", "atMostAbove", "credit", "creditOf", "minimum", "minimumWith", "maximum", "receiptsOver", "profitFrom", "cite"]);
      const id = text(b.id, `${p}.id`), share = b.share === undefined ? HUNDRED : percent(b.share, `${p}.share`);
      const base = oneOf(b.base, `${p}.base`, ["profit", "receipts", "bucket"]), of = b.of === undefined ? null : text(b.of, `${p}.of`);
      if ((base === "bucket") !== (of !== null)) fail(p, "of goes with the base bucket, and only with it");
      if (of !== null && !chain.has(of)) fail(`${p}.of`, `${of} is not an earlier bucket`);
      const sharesOf = (v: unknown, field: string) => v === undefined ? [] : list(v, `${p}.${field}`).map((m, i) => {
        const q = `${p}.${field}[${i}]`, o = bag(m, q, ["bucket", "share"]), bucket = text(o.bucket, `${q}.bucket`);
        if (!chain.has(bucket)) fail(q, `${bucket} is not an earlier bucket`);
        return { bucket, share: percent(o.share, `${q}.share`) };
      });
      const minus = sharesOf(b.minus, "minus"), creditOf = sharesOf(b.creditOf, "creditOf");
      if ((b.tables === undefined) === (b.curve === undefined)) fail(p, "needs either tables or a curve");
      const banded = b.tables === undefined ? null : tablesOf(b.tables, `${p}.tables`, steps);
      if (banded?.stepped) stepped = true;
      const curve = b.curve === undefined ? null : curveOf(b.curve, `${p}.curve`);
      const atMostShare = b.atMostShare === undefined ? null : percent(b.atMostShare, `${p}.atMostShare`);
      if (atMostShare !== null && curve) fail(p, "atMostShare is for tables only");
      const atMostAbove = unitsOr(b.atMostAbove, `${p}.atMostAbove`, null);
      if (atMostAbove !== null && (curve || atMostShare !== null)) fail(p, "atMostAbove is for tables only, and not beside atMostShare");
      const depth = Math.max((of === null ? 0 : chain.get(of)!) + (share === HUNDRED ? 0 : 1), ...minus.map((m) => chain.get(m.bucket)! + (m.share === HUNDRED ? 0 : 1)));
      // Nothing and the whole are not percentages: they add no decimals.
      const plain = banded?.tables.every((t) => t.bands.every((x) => x.rate === 0n || x.rate === HUNDRED)) ?? true;
      const links = Math.max(plain ? depth : depth + 1, ...creditOf.map((m) => chain.get(m.bucket)! + (m.share === HUNDRED ? 0 : 1)));
      if (links > 4) fail(p, "more than four percentages in a row cannot be held exactly");
      const together = b.minimumWith === undefined ? null : bag(b.minimumWith, `${p}.minimumWith`, ["buckets", "amount"]);
      const minimumWith = together && { buckets: list(together.buckets, `${p}.minimumWith.buckets`).map((v, i) => { const x = text(v, `${p}.minimumWith.buckets[${i}]`); return chain.has(x) ? x : fail(`${p}.minimumWith`, `${x} is not an earlier bucket`); }), amount: units(together.amount, `${p}.minimumWith.amount`) };
      if (minimumWith && (minimumWith.buckets.length === 0 || new Set(minimumWith.buckets).size !== minimumWith.buckets.length)) fail(`${p}.minimumWith`, "names each earlier bucket once");
      // A curve ends in whole units, so the count starts again. A shared minimum is as fine as the buckets it is shared with.
      chain.set(id, Math.max(curve && creditOf.length === 0 ? 0 : links, ...(minimumWith?.buckets ?? []).map((x) => chain.get(x)!)));
      const cite = b.cite === undefined ? [] : list(b.cite, `${p}.cite`).map((c, i) => cited(c, `${p}.cite[${i}]`));
      if (cite.length === 0) fail(p, "has no source");
      const minimum = unitsOr(b.minimum, `${p}.minimum`, 0n), maximum = unitsOr(b.maximum, `${p}.maximum`, null);
      if (maximum !== null && maximum < minimum) fail(p, "the maximum is below the minimum");
      const bucket: Bucket = {
        id, aside: b.aside === undefined ? false : yes(b.aside, `${p}.aside`), kind: oneOf(b.kind, `${p}.kind`, ["income", "social", "other"]), name: words(b.name, `${p}.name`),
        base, of, share, deduct: unitsOr(b.deduct, `${p}.deduct`, 0n), minus,
        tables: banded?.tables ?? null, curve, atMostShare, atMostAbove, credit: unitsOr(b.credit, `${p}.credit`, 0n), creditOf, minimum, minimumWith, maximum,
        receiptsOver: unitsOr(b.receiptsOver, `${p}.receiptsOver`, null), profitFrom: unitsOr(b.profitFrom, `${p}.profitFrom`, null), cite,
      };
      // A tax on a tax rises by its own rate times the rate of the tax below it.
      const slope = (share * steepest(bucket) * (of === null ? HUNDRED : slopes.get(of)!) + HUNDRED * HUNDRED - 1n) / (HUNDRED * HUNDRED);
      slopes.set(id, slope); if (!bucket.aside) highest += slope;
      return bucket;
    });
    if (buckets.every((b) => b.aside)) fail(at, "needs a bucket");
    unique(buckets.map((b) => b.id), `${at}.buckets`);
    if (highest > HUNDRED) fail(at, "all buckets together could take more than the whole");
    if (steps && !stepped) fail(at, "says steps and has none");
    return { id: text(s.id, `${at}.id`), name: words(s.name, `${at}.name`), when: s.when === null ? null : words(s.when, `${at}.when`), receiptsUpTo: unitsOr(s.receiptsUpTo, `${at}.receiptsUpTo`, null), steps, buckets };
  });
  unique(schemes.map((s) => s.id), "schemes");
  if (f.choose !== undefined && (f.choose !== true || schemes.length < 2)) fail("choose", "is only for a country with more than one scheme");

  const notCounted = list(f.notCounted, "notCounted").map((v, i): NotCounted => {
    const at = `notCounted[${i}]`, n = bag(v, at, ["en", "ar"], ["most"]);
    return { ...words({ en: n.en, ar: n.ar }, at), most: n.most === undefined ? false : yes(n.most, `${at}.most`) };
  });
  if (notCounted.length === 0) fail("notCounted", "must say what is not counted");

  const behind = schemes.flatMap((s) => s.buckets.flatMap((b) => b.cite)).map((n) => ({ n, s: sources[n]! }));
  if (said === "basic" && schemes.length > 0) fail("level", "says basic and holds a figure");
  if (said !== "basic" && schemes.length === 0) fail("level", `says ${said} and holds no figure`);
  if (said === "official") for (const { n, s } of behind) {
    if (!s.official) fail(`sources[${n}]`, "says official, and this source is not the authority's own");
    if (s.taxYear !== taxYear) fail(`sources[${n}]`, `says official, and this source is for ${s.taxYear}`);
  }
  if (said === "official" && notCounted.some((n) => n.most)) fail("level", "says official and leaves out a part most freelancers pay");
  const level: Level = schemes.length === 0 ? "basic"
    : behind.every(({ s }) => s.official && s.taxYear === taxYear) && !notCounted.some((n) => n.most) ? "official" : "estimate";
  if (level !== said) fail("level", `says ${said}, and the content is ${level}`);

  const deadlines = list(f.deadlines, "deadlines").map((v, i): RuleDeadline => {
    const at = `deadlines[${i}]`, d = bag(v, at, ["id", "kind", "month", "day", "yearOffset", "weekend", "name", "when", "cite"]);
    return {
      id: text(d.id, `${at}.id`), kind: oneOf(d.kind, `${at}.kind`, ["file", "pay", "register", "report", "receive"]), ...day(d, at),
      yearOffset: whole(d.yearOffset, `${at}.yearOffset`, 0, 2) as 0 | 1 | 2, weekend: oneOf(d.weekend, `${at}.weekend`, ["keep", "next-weekday"]),
      name: words(d.name, `${at}.name`), when: words(d.when, `${at}.when`), cite: cited(d.cite, `${at}.cite`),
    };
  });
  unique(deadlines.map((d) => d.id), "deadlines");

  const holidays = f.holidays === undefined ? [] : list(f.holidays, "holidays").map((v, i): RuleHoliday => {
    const at = `holidays[${i}]`, fixed = typeof v === "object" && v !== null && Object.hasOwn(v, "day");
    const h = bag(v, at, fixed ? ["name", "month", "day", "cite"] : ["name", "month", "weekday", "nth", "cite"]);
    const name = words(h.name, `${at}.name`), cite = cited(h.cite, `${at}.cite`);
    // Not every month has a fifth Monday. Weekdays count from Sunday, which is 0.
    return fixed ? { name, ...day(h, at), cite }
      : { name, month: whole(h.month, `${at}.month`, 1, 12), weekday: whole(h.weekday, `${at}.weekday`, 0, 6), nth: whole(h.nth, `${at}.nth`, 1, 4), cite };
  });
  if (holidays.length > 0 && !deadlines.some((d) => d.weekend === "next-weekday")) fail("holidays", "move no date in this file");

  const suggestions = list(f.suggestions, "suggestions").map((v, i): Suggestion => {
    const at = `suggestions[${i}]`, s = bag(v, at, ["id", "if", "text", "cite"], ["ask"]);
    const c = bag(s.if, `${at}.if`, [], ["receiptsUnder", "receiptsUpTo", "receiptsFrom", "receiptsOver"]);
    return {
      id: text(s.id, `${at}.id`), if: Object.fromEntries(Object.entries(c).map(([k, x]) => [k, units(x, `${at}.if.${k}`)])),
      text: words(s.text, `${at}.text`), ask: s.ask === undefined ? null : words(s.ask, `${at}.ask`), cite: cited(s.cite, `${at}.cite`),
    };
  });
  unique(suggestions.map((s) => s.id), "suggestions");

  const amount = (v: unknown, place: string) => typeof v === "string" && /^\d{1,15}(\.\d+)?$/.test(v) ? v : fail(place, "is a plain amount in text");
  const examples = list(f.examples, "examples").map((v, i): Example => {
    const at = `examples[${i}]`, e = bag(v, at, ["scheme", "receipts", "expenses", "expect"]);
    const scheme = schemes.find((s) => s.id === e.scheme) ?? fail(at, `there is no scheme ${String(e.scheme)}`);
    const want = bag(e.expect, `${at}.expect`, scheme.buckets.filter((b) => !b.aside).map((b) => b.id));
    return {
      scheme: scheme.id, receipts: amount(e.receipts, `${at}.receipts`), expenses: amount(e.expenses, `${at}.expenses`),
      expect: Object.fromEntries(Object.entries(want).map(([k, x]) => [k, amount(x, `${at}.expect.${k}`)])),
    };
  });
  for (const s of schemes) if (!examples.some((e) => e.scheme === s.id)) fail("examples", `${s.id} has no worked example`);

  return {
    country, taxYear, version, level, currency, timeZone, taxYearStart, disclaimer: DISCLAIMER, schemes, choose: f.choose === true, notCounted, deadlines, holidays, suggestions, sources,
    open: list(f.open, "open").map((v, i) => words(v, `open[${i}]`)), examples,
  };
}
/** `URL.canParse` is missing in browsers of 2023, and in the web view of phones from that year. */
function isAddress(text: string): boolean { try { return new URL(text).hostname !== ""; } catch { return false; } }
