import { MONTHS, cleanText, splitRow } from "./text.ts";

/**
 * Takes people's names and account numbers out of a page before it goes to a model, and puts them back in the answer.
 * Names cannot be listed, so this looks where statements print them: after a label or a title, in a payee column, beside
 * "from" and "to", and wherever a name the workspace already knows appears. A bare name anywhere else is not recognised.
 * Hiding too much costs little, because the person gets the real words back. Hiding an amount would lose it, so when a
 * number could be an amount or a date it stays.
 */
export interface Hidden {
  readonly text: string;
  readonly names: number;
  readonly numbers: number;
  readonly restore: (reply: string) => string;
}

/** Every name is tried at every place of the page, so their number is limited. The page is then not sent at all. */
export const MAX_NAMES = 500;
export class TooManyNames extends Error { override name = "TooManyNames"; }

const D = "[0-9٠-٩۰-۹]";
const CURRENCY = "USD|EUR|GBP|EGP|JPY|KWD|BHD|JOD|TND|SAR|AED|[$€£¥]|دولار|يورو|جنيه|دينار|ريال|درهم";
const IBAN = /(?<![A-Za-z0-9])[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}(?![.,]\d)){2,7}(?: ?[A-Z0-9]{1,3}(?![.,]\d))?(?![A-Za-z0-9])/g;
const CARD = new RegExp(`(?<!${D})${D}{4}(?:[ -]${D}{4}){3}(?!${D}|[.,٫٬]${D})`, "g");
const MASKED = new RegExp(`(?<![\\p{L}\\p{N}])(?:(?:[*•]{2,}|[xX]{2,})[ -]?)+${D}{2,6}(?!${D}|[.,٫٬]${D})`, "gu");
/** Nine digits or more in one run. An amount that long is printed with separators. */
const LONG = new RegExp(`(?<!${D}|[.٫])${D}{9,}(?!${D}|[.٫]${D})`, "g");
const DIGITS = `(?:${D}{2}[ -]${D}{2}[ -]${D}{2}(?:[ ,;|]+${D}{6,})?|${D}{4}(?:[ -]${D}{4})+|${D}{4,}(?:-${D}+)*)(?!${D}|[.,٫٬]${D}{1,3}(?!${D}))`;
/** "Account number" may stand in the cell before. "Card" alone may be a kind of payment with its amount in the next cell. */
const LABELLED = [
  new RegExp(`((?:\\b(?:(?:account|acct\\.?|a/c|card|routing) ?(?:number|no\\.?|num\\.?)|iban|sort code)|رقم (?:ال)?(?:حساب|بطاقة)|(?:ال)?[آا]يبان)["'\\s:;,|#]*)(${DIGITS})`, "gi"),
  new RegExp(`((?:\\b(?:account|acct\\.?|a/c|card)(?: ending(?: in)?)?|(?:حساب|بطاقة)(?: رقم)?) ?[:#]? ?)(${DIGITS})`, "gi"),
];
const DATE_FIRST = new RegExp(`^(?:${D}{4}-${D}{1,2}-${D}{1,2}|${D}{1,2}-${D}{1,2}-${D}{4})(?!${D})`);
const TIMESTAMP = /^(?:19|20)\d\d(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:\d{4}|\d{6})$/;
const THEN_CURRENCY = new RegExp(`^\\s?(?:${CURRENCY})`);

const CLEAR_LABEL = "account holder|account name|card ?holder|(?:customer|client|beneficiary|payee|sender|recipient|full) name|اسم (?:صاحب الحساب|العميل|المستفيد|المحول)|صاحب الحساب";
const LABEL = new RegExp(`^(?:${CLEAR_LABEL}|holder|customer|client|name|member|profile|beneficiary|payee|sender|recipient|cashier|served by|العميل|المستفيد|المحول إليه|الاسم)$`, "i");
const LABEL_THEN_NAME = new RegExp(`^(?:${CLEAR_LABEL}) (.+)$`, "i");
/** A row with one of these is the head of a table, so the cell after "Name" is another heading. */
const HEADING = /^(?:(?:transaction |booking |value )?date|amount|currency|ccy|balance|debit|credit|paid (?:in|out)|money (?:in|out)|type|status|description|details|reference|التاريخ|تاريخ الحركة|المبلغ|العملة|الرصيد|دائن|مدين|البيان|النوع)$/i;
const TITLE = /(?<![\p{L}\p{N}])(?:M[rR]|M[rR][sS]|M[sS]|Miss|MISS|Mx|Dr|Eng|Prof|(?:السيد|الأستاذ|الدكتور|المهندس)ة?)\.?\s+/gu;
const PARTY = /\b(?:from|to|by|for)\s+/gi;
const PARTY_AR = /(?:تحويل|حوالة|دفعة|إيداع)(?: وارد| واردة| صادر| صادرة)? (?:من|إلى|الى)\s+/g;
/** Words that end a name, or that would cost the reader a date, a currency or a direction if they were hidden. */
const STOP = new RegExp(`^(?:${CURRENCY}|january|february|march|april|june|july|august|september|october|november|december|ref|reference|invoice|inv|total|subtotal|balance|account|card|fee|charge|payment|transfer|date|on|abroad|مبلغ|بتاريخ|رقم|فاتورة|رسوم|حساب|بطاقة|بقيمة)$`, "i");
/** A business is not a person, and its name helps the reader. */
const BUSINESS = /(?:^|\s)(?:ltd|limited|llc|inc|plc|gmbh|co|company|bank|studios?|agency|media|games|software|group|platform|store|shop|شركة|مؤسسة|بنك|استوديو|مكتب|متجر|وكالة|مصرف|جمعية)(?:\s|$)/i;
const ends = (word: string) => STOP.test(word) || Object.hasOwn(MONTHS, word.toLowerCase());
const PARTICLE = /^(?:de|del|der|den|da|di|la|le|van|von|bin|bint|ibn|al|el)$/;

/** The words at the start of this text that can be a name, four at most. */
function leadingName(text: string, capitals: boolean, fewest: number): string | null {
  const words: string[] = [];
  for (const word of text.trim().split(/[,;:|\t"()]/)[0]!.split(/ +/).slice(0, 4)) {
    const bare = word.replace(/[^\p{L}\p{M}.]+$/u, "");
    if (!/^\p{L}[\p{L}\p{M}'’.-]*$/u.test(bare) || ends(bare)) break;
    if (capitals && !/^[\p{Lu}\p{Lo}]/u.test(bare) && !(words.length && PARTICLE.test(bare))) break;
    words.push(bare);
    if (bare !== word) break;
  }
  while (words.length && PARTICLE.test(words.at(-1)!)) words.pop();
  const name = words.join(" ");
  return words.length >= fewest && name.replace(/[^\p{L}]/gu, "").length >= 3 ? name : null;
}

function findNames(lines: readonly string[], known: readonly string[]): Set<string> {
  const names = new Set<string>();
  /** The surname alone is hidden too. Statements often print "WOBBLETHORPE P". */
  const person = (name: string | null) => {
    if (!name) return;
    names.add(name);
    const last = name.split(" ").at(-1)!;
    if (name.includes(" ") && last.length >= 4 && !ends(last)) names.add(last);
  };
  for (const k of known) person(leadingName(cleanText(k), false, 1));
  let columns: { sep: string; at: number[] } | null = null;
  for (const line of lines) {
    if (names.size > MAX_NAMES) throw new TooManyNames();
    const cells = line.split(/[:,;|\t"]+|\s{2,}/).map((c) => c.trim()).filter(Boolean);
    if (cells.some((c) => HEADING.test(c))) {
      const sep = [",", ";", "\t", "|"].find((s) => splitRow(line, s).length > 2);
      const at = sep ? splitRow(line, sep).flatMap((c, i) => (LABEL.test(c) ? [i] : [])) : [];
      columns = sep && at.length ? { sep, at } : null;
      continue;
    }
    if (columns) {
      const row = splitRow(line, columns.sep);
      for (const i of columns.at) if (row[i] && !BUSINESS.test(row[i]!)) person(leadingName(row[i]!, false, 1));
    }
    cells.forEach((c, i) => {
      const value = LABEL.test(c) ? cells[i + 1] : LABEL_THEN_NAME.exec(c)?.[1];
      if (value && !BUSINESS.test(value)) person(leadingName(value, false, 1));
    });
    for (const m of line.matchAll(TITLE)) person(leadingName(line.slice(m.index + m[0].length), true, 1));
    for (const [pattern, fewest] of [[PARTY, 2], [PARTY_AR, 1]] as const) for (const m of line.matchAll(pattern)) {
      const name = leadingName(line.slice(m.index + m[0].length), true, fewest);
      if (name && !BUSINESS.test(name)) names.add(name);
    }
  }
  if (names.size > MAX_NAMES) throw new TooManyNames();
  return names;
}

/** Throws `TooManyNames` rather than leave any of them on the page. */
export function hidePeople(text: string, known: readonly string[] = []): Hidden {
  const tagOf = new Map<string, string>(), realOf = new Map<string, string>();
  const count = { NAME: 0, NUMBER: 0 }, next = { NAME: 0, NUMBER: 0 };
  const page = text.toUpperCase();
  /** Letters and no digits, so nobody reads a tag as an amount. A tag the page already prints is passed over. */
  const tag = (kind: "NAME" | "NUMBER", real: string): string => {
    const seen = tagOf.get(real);
    if (seen) return seen;
    let made: string;
    do { const n = next[kind]++; made = `[${kind} ${String.fromCharCode(65 + (n % 26)).repeat(Math.floor(n / 26) + 1)}]`; } while (page.includes(made));
    count[kind]++;
    tagOf.set(real, made);
    realOf.set(made, real);
    return made;
  };

  let out = text.replace(IBAN, (m) => tag("NUMBER", m)).replace(CARD, (m) => tag("NUMBER", m));
  for (const pattern of LABELLED) out = out.replace(pattern, (all: string, label: string, number: string, at: number, whole: string) => {
    const short = number.replace(/[ -]/g, "").length < 7;
    return DATE_FIRST.test(number) || (short && THEN_CURRENCY.test(whole.slice(at + all.length))) ? all : label + tag("NUMBER", number);
  });
  out = out.replace(MASKED, (m, at: number, whole: string) => (THEN_CURRENCY.test(whole.slice(at + m.length)) ? m : tag("NUMBER", m)))
    .replace(LONG, (m) => (TIMESTAMP.test(m) ? m : tag("NUMBER", m)));

  const names = [...findNames(out.split("\n"), known)].sort((a, b) => b.length - a.length);
  if (names.length) {
    const any = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll(" ", " +")).join("|");
    // The first half steps over tags, ours and any the page prints, so a surname can never break one.
    out = out.replace(new RegExp(`\\[(?:NAME|NUMBER) [A-Z]+\\]|(?<![\\p{L}\\p{N}\\p{M}])(?:${any})(?![\\p{L}\\p{N}\\p{M}])`, "giu"), (m) => (m.startsWith("[") ? m : tag("NAME", m)));
  }

  return {
    text: out, names: count.NAME, numbers: count.NUMBER,
    // A model may change the case or the space of a tag. One that was never made is left as it is.
    restore: (reply) => reply.replace(/\[\s*(NAME|NUMBER)[\s_-]*([A-Z]+)\s*\]/gi, (m, kind: string, letters: string) => realOf.get(`[${kind} ${letters}]`.toUpperCase()) ?? m),
  };
}
