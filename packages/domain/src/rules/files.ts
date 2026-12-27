import { existsSync, readFileSync, readdirSync } from "node:fs";
import { type Level, type Rules, RulesError, readRules } from "./format.ts";

/** Node only. A screen gets its rules from the server or from its build. */
export * from "./format.ts";
export * from "./engine.ts";

const FOLDER = new URL("../../rules/", import.meta.url);
const key = (r: Rules) => `${r.country}-${r.taxYear}`;

function load(folder: URL, nameOf: (r: Rules) => string): Rules[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter((n) => n.endsWith(".json") && n !== "published.json").sort().map((name) => {
    const rules = readRules(JSON.parse(readFileSync(new URL(name, folder), "utf8")));
    if (name !== `${nameOf(rules)}.json`) throw new RulesError(`${name}: should be called ${nameOf(rules)}.json`);
    return rules;
  });
}

/** Read once, when the module loads, so a bad file stops the start and not a person's figure. */
export const CURRENT: readonly Rules[] = load(FOLDER, key);
/** Versions that were replaced. An old figure can still be made from them. */
export const KEPT: readonly Rules[] = load(new URL("kept/", FOLDER), (r) => `${key(r)}@${r.version}`);

/** The file of that year, else the nearest earlier one, else the earliest. Null when the country has none. */
export function rulesFor(country: string, taxYear: number, from: readonly Rules[] = CURRENT): { rules: Rules; borrowed: boolean } | null {
  const years = from.filter((r) => r.country === country).sort((a, b) => a.taxYear - b.taxYear);
  const rules = years.findLast((r) => r.taxYear <= taxYear) ?? years[0];
  return rules ? { rules, borrowed: rules.taxYear !== taxYear } : null;
}

/** Countries at each level, by the newest file of each. */
export function ruleCounts(from: readonly Rules[] = CURRENT): Record<Level, number> {
  const counts: Record<Level, number> = { official: 0, estimate: 0, basic: 0 };
  for (const country of new Set(from.map((r) => r.country))) counts[rulesFor(country, Infinity, from)!.rules.level] += 1;
  return counts;
}
