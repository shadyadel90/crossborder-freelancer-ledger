import { existsSync, readFileSync, readdirSync } from "node:fs";
import { taxYearOf } from "../calendar.ts";
import { COUNTRY_CODES, countryOf } from "../countries.ts";
import { type Level, type Rules, RulesError, readRules } from "./format.ts";

/** Node only. A screen gets its rules from the server or from its build. */
export * from "./format.ts";
export * from "./engine.ts";
export * from "./answer.ts";

/** The file behind each set of rules, as it was read. An app gets this one, because JSON has no whole numbers of any size. */
const FILES = new WeakMap<Rules, object>(), BYTES = new WeakMap<Rules, Buffer>();
function read(json: object, bytes?: Buffer): Rules {
  const rules = readRules(json);
  FILES.set(rules, json);
  if (bytes) BYTES.set(rules, bytes);
  return rules;
}
export const fileOf = (rules: Rules): object => FILES.get(rules)!;
/** The file on disk, byte for byte. A signature is for these bytes. Null when a country has no file. */
export const bytesOf = (rules: Rules): Buffer | null => BYTES.get(rules) ?? null;

const FOLDER = new URL("../../rules/", import.meta.url);
const key = (r: Rules) => `${r.country}-${r.taxYear}`;

function load(folder: URL, nameOf: (r: Rules) => string): Rules[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((n) => /^[A-Z]{2}-/.test(n) && n.endsWith(".json")).sort().map((name) => {
    const bytes = readFileSync(new URL(name, folder)), rules = read(JSON.parse(bytes.toString("utf8")), bytes);
    if (name !== `${nameOf(rules)}.json`) throw new RulesError(`${name}: should be called ${nameOf(rules)}.json`);
    return rules;
  });
}

/** Read once, when the module loads, so a bad file stops the start and not a person's figure. */
export const CURRENT: readonly Rules[] = load(FOLDER, key);
/** Versions that were replaced. An old figure can still be made from them. */
export const KEPT: readonly Rules[] = load(new URL("kept/", FOLDER), (r) => `${key(r)}@${r.version}`);

/** What stands in for a country with no file: its money and its clock. No scheme and no date, because nobody has read its law yet. */
const BASIC = new Map<string, Rules>();
function basicRules(country: string, taxYear: number): Rules {
  const id = `${country}-${taxYear}`, { currency, timeZone } = countryOf(country);
  const known = BASIC.get(id);
  if (known) return known;
  const rules = read({
    country, taxYear, version: `${taxYear}.1`, level: "basic", currency, timeZone,
    // Only how the ledger is grouped. The screen says that this is our grouping and not the law.
    taxYearStart: { month: 1, day: 1 }, schemes: [],
    notCounted: [{ en: "Every tax. The rules of this country have not been read yet.", ar: "كل الضرائب. قواعد هذه الدولة لم تُقرأ بعد." }],
    deadlines: [], suggestions: [], sources: [], open: [], examples: [],
  });
  BASIC.set(id, rules);
  return rules;
}

export interface Found { readonly rules: Rules; /** The rules are those of another year. */ readonly borrowed: boolean }
/** The file of that year, else the nearest earlier one, else the earliest. A country without a file gets `basic` rules, which hold no figure. */
export function rulesFor(country: string, taxYear: number, from: readonly Rules[] = CURRENT): Found {
  const years = from.filter((r) => r.country === country).sort((a, b) => a.taxYear - b.taxYear);
  const rules = years.findLast((r) => r.taxYear <= taxYear) ?? years[0];
  return rules ? { rules, borrowed: rules.taxYear !== taxYear } : { rules: basicRules(country, taxYear), borrowed: false };
}
/** The tax year that holds a date, with its rules. */
export function rulesOn(country: string, date: string): Found & { readonly taxYear: number } {
  const taxYear = taxYearOf(rulesFor(country, Number(date.slice(0, 4))).rules, date);
  return { ...rulesFor(country, taxYear), taxYear };
}

/** The clock a country's days are counted by: the one its newest file names, else that of its capital. */
export const clockOf = (country: string): { readonly timeZone: string } => CURRENT.findLast((r) => r.country === country) ?? countryOf(country);

/** The level of a country, by its newest file. */
export const levelOf = (country: string, from: readonly Rules[] = CURRENT): Level => from.filter((r) => r.country === country).sort((a, b) => b.taxYear - a.taxYear)[0]?.level ?? "basic";
/** Every country counts once. */
export function ruleCounts(from: readonly Rules[] = CURRENT): Record<Level, number> {
  const counts: Record<Level, number> = { official: 0, estimate: 0, basic: 0 };
  for (const country of COUNTRY_CODES) counts[levelOf(country, from)] += 1;
  return counts;
}
