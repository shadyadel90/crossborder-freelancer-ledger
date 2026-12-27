import { type CountryCode, type Money, toDecimal } from "@ledger/domain";
import { ar } from "./ar.ts";
import { notesAr } from "./notes-ar.ts";
import { en, type MessageKey } from "./en.ts";

export type { MessageKey };
export { APP_NAME } from "./name.ts";
export type Lang = "en" | "ar";

/** One entry per locale. A new language is a message file plus a line here. */
export interface LocalePack {
  readonly tag: string;
  readonly dir: "ltr" | "rtl";
  readonly messages: Readonly<Record<MessageKey, string>>;
}

/**
 * Arabic uses Western digits on purpose. Amounts sit beside currency codes, inputs and file
 * content, and one digit style on a screen is easier to check than two.
 */
export function localeFor(lang: Lang, country: string): LocalePack {
  if (lang === "ar") return { tag: "ar-EG-u-nu-latn", dir: "rtl", messages: ar };
  return { tag: country === "US" ? "en-US" : "en-GB", dir: "ltr", messages: en };
}

export const DEFAULT_LANG: Readonly<Record<CountryCode, Lang>> = { EG: "ar", GB: "en", US: "en" };

/** The name of a country as the system writes it, so no list of names is kept here. */
export const countryName = (locale: LocalePack, code: string): string => new Intl.DisplayNames(locale.tag, { type: "region" }).of(code) ?? code;

export const hasMessage = (key: string): key is MessageKey => Object.hasOwn(en, key);

export function translate(locale: LocalePack, key: MessageKey, values: Readonly<Record<string, string | number>> = {}): string {
  return locale.messages[key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? `{${name}}`));
}

/** Groups the digits of the exact decimal string. The amount never becomes a float. */
export function formatAmount(m: Money): string {
  const text = toDecimal(m);
  const [whole, fraction] = text.replace("-", "").split(".") as [string, string | undefined];
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ",");
  return `${text.startsWith("-") ? "\u2212" : ""}${grouped}${fraction === undefined ? "" : `.${fraction}`}`;
}

export function formatDate(locale: LocalePack, date: string, style: "full" | "short" = "short"): string {
  return new Intl.DateTimeFormat(locale.tag, { timeZone: "UTC", day: "numeric", month: style === "full" ? "long" : "short", year: "numeric" }).format(new Date(`${date.slice(0, 10)}T00:00:00Z`));
}

export function formatInstant(locale: LocalePack, instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale.tag, { timeZone, dateStyle: "medium", timeStyle: "short" }).format(new Date(instant));
}

export function plural(locale: LocalePack, n: number): "one" | "two" | "few" | "other" {
  const rule = new Intl.PluralRules(locale.tag).select(n);
  return rule === "one" || rule === "two" || rule === "few" ? rule : "other";
}

/** The safety rules are written in English. This gives them in Arabic where a translation exists. */
export function packNote(lang: Lang, english: string): string {
  return lang === "ar" ? notesAr[english] ?? english : english;
}
