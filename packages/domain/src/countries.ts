import RECORDS from "../rules/countries.json" with { type: "json" };
import type { Currency } from "./money.ts";

/** Kept out of `index.ts`, because a page that never lists the countries should not carry them. */
export type Region = "eu-central" | "me-central" | "us-east";
export interface CountryRecord { readonly currency: Currency; readonly timeZone: string; readonly region: Region; readonly continent: string }

/** Every country or territory with an ISO 3166-1 code of its own and people living there, and XK. Names come from the system, in the language on screen. */
export const COUNTRIES = RECORDS as Readonly<Record<string, CountryRecord>>;
export const COUNTRY_CODES: readonly string[] = /* @__PURE__ */ Object.keys(RECORDS);

export function countryOf(code: string): CountryRecord {
  const record = Object.hasOwn(COUNTRIES, code) ? COUNTRIES[code] : undefined;
  if (!record) throw new Error(`There is no country ${JSON.stringify(code)}`);
  return record;
}
