import type { CountryCode } from "@ledger/domain";
import { scanForInstructions } from "./injection.ts";
import { toAsciiDigits } from "./text.ts";
import { type Provider, ProviderError, type ProviderReply, type ProviderRequest } from "./types.ts";

/**
 * The offline stand-in. It is a small rule-based reader, not a language model, and its results
 * say nothing about how a model would do. It sits behind the same interface so the gateway, the
 * demo and the evals run with no key and no network.
 *
 * On its first try it copies unusual numbers as printed ("1.250,00"), which the schema refuses.
 * That is deliberate: it makes the repair path run on real input.
 */
export interface MockOptions {
  readonly name?: string;
  /** Fails this many calls before it answers, to exercise failover. */
  readonly failFirst?: number;
  /** Always answers with text that cannot be repaired. */
  readonly alwaysInvalid?: boolean;
}

interface Num { value: string; negative: boolean; plain: boolean; currency: string | null; at: number }
interface Line { date: string | null; description: string; direction: "in" | "out" | null; amount: string | null; currency: string | null; sourceLine: number | null }

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  يناير: 1, فبراير: 2, مارس: 3, أبريل: 4, ابريل: 4, مايو: 5, يونيو: 6, يوليو: 7, أغسطس: 8, اغسطس: 8, سبتمبر: 9, أكتوبر: 10, اكتوبر: 10, نوفمبر: 11, ديسمبر: 12,
};
const CODES = "USD|EUR|GBP|EGP|JPY|KWD|BHD|JOD|TND|SAR|AED";
const SIGNS: [RegExp, string][] = [
  [/US\$|دولار/, "USD"], [/€|يورو/, "EUR"], [/E£|\bLE\b|ج\.?\s?م|جنيه مصري/, "EGP"], [/£|إسترليني|استرليني/, "GBP"], [/¥/, "JPY"], [/د\.ك|دينار كويتي/, "KWD"],
];
const SKIP = /\b(opening|closing|brought forward|carried forward|sub-?total|available)\b|رصيد (أول|آخر|افتتاحي|ختامي)|الرصيد (الافتتاحي|الختامي)|المجموع الفرعي/i;
const TOTAL = /\b(grand total|total paid|amount paid|total due|total)\b|الإجمالي|الاجمالي|المدفوع|المبلغ المدفوع/i;

function currencyIn(text: string): string | null {
  const code = new RegExp(`(?:^|[^A-Za-z])(${CODES})(?![A-Za-z])`).exec(text)?.[1];
  if (code) return code;
  return SIGNS.find(([re]) => re.test(text))?.[1] ?? null;
}

/** Works out which separator is the decimal one. `plain` is false when that took a decision. */
function readNumber(token: string): { value: string; plain: boolean } | null {
  const t = token.replace(/[' ]/g, "");
  const dot = t.lastIndexOf("."), comma = t.lastIndexOf(",");
  let value: string;
  if (dot >= 0 && comma >= 0) value = dot > comma ? t.replaceAll(",", "") : t.replaceAll(".", "").replace(",", ".");
  else if (comma >= 0) value = /^\d{1,3}(,\d{3})+$/.test(t) ? t.replaceAll(",", "") : t.replace(",", ".");
  else if (dot >= 0 && (t.match(/\./g) ?? []).length > 1) value = t.replaceAll(".", "");
  else value = t;
  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  return { value, plain: !(comma >= 0 && comma > dot) || /^\d{1,3}(,\d{3})+$/.test(t) };
}

function numbersIn(raw: string): Num[] {
  const line = toAsciiDigits(raw);
  const arabicDigits = line !== raw && /[٠-٩۰-۹]/.test(raw);
  const out: Num[] = [];
  for (const m of line.matchAll(/(\()?([-−+])?\s?((?:US|E)?[$€£¥])?\s?(\d{1,3}(?:[ '](?=\d{3}(?:\D|$))\d{3})+(?:[.,]\d+)?|\d[\d.,]*\d|\d)\s?([-−](?!\d))?(\))?/g)) {
    const read = readNumber(m[4]!);
    if (!read) continue;
    const near = line.slice(Math.max(0, m.index! - 5), m.index! + m[0].length + 14);
    out.push({
      value: read.value, plain: read.plain && !arabicDigits, at: m.index!,
      negative: Boolean(m[2] && m[2] !== "+") || Boolean(m[5]) || Boolean(m[1] && m[6]),
      currency: m[3] ? currencyIn(m[3]) : currencyIn(near),
    });
  }
  return out;
}

interface FoundDate { iso: string | null; raw: string; end: number; start: number }
function dateIn(raw: string, order: "dmy" | "mdy" | null): FoundDate | null {
  const line = toAsciiDigits(raw);
  const pad = (n: number | string) => String(n).padStart(2, "0");
  let m = /(?<!\d)(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(line);
  if (m) return { iso: `${m[1]}-${pad(m[2]!)}-${pad(m[3]!)}`, raw: m[0], start: m.index, end: m.index + m[0].length };
  m = /(?<!\d)(\d{1,2})[ -]([A-Za-z]{3,9}|[\u0621-\u064A]{4,7})\.?,?[ -](\d{4})/.exec(line);
  if (m) {
    const month = MONTHS[m[2]!.toLowerCase()] ?? MONTHS[m[2]!.slice(0, 3).toLowerCase()];
    if (month) return { iso: `${m[3]}-${pad(month)}-${pad(m[1]!)}`, raw: m[0], start: m.index, end: m.index + m[0].length };
  }
  m = /([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})/.exec(line);
  if (m && MONTHS[m[1]!.slice(0, 3).toLowerCase()]) return { iso: `${m[3]}-${pad(MONTHS[m[1]!.slice(0, 3).toLowerCase()]!)}-${pad(m[2]!)}`, raw: m[0], start: m.index, end: m.index + m[0].length };
  m = /(?<!\d)(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/.exec(line);
  if (m) {
    const a = Number(m[1]), b = Number(m[3]), year = m[4]!.length === 2 ? `20${m[4]}` : m[4];
    const o = a > 12 ? "dmy" : b > 12 ? "mdy" : m[2] === "." ? "dmy" : a === b ? "dmy" : order;
    const iso = o === "dmy" ? `${year}-${pad(b)}-${pad(a)}` : o === "mdy" ? `${year}-${pad(a)}-${pad(b)}` : null;
    return { iso, raw: m[0], start: m.index, end: m.index + m[0].length };
  }
  return null;
}

/** One clear date in a document (day above 12) settles the order for the rest. */
function dayOrder(lines: string[]): "dmy" | "mdy" | null {
  for (const l of lines) {
    const m = /(?<!\d)(\d{1,2})[/-](\d{1,2})[/-]\d{2,4}(?!\d)/.exec(toAsciiDigits(l));
    if (m && Number(m[1]) > 12) return "dmy";
    if (m && Number(m[2]) > 12) return "mdy";
  }
  return null;
}

function splitRow(line: string, sep: string): string[] {
  const cells: string[] = [];
  let cell = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === '"') { if (quoted && line[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (c === sep && !quoted) { cells.push(cell.trim()); cell = ""; }
    else cell += c;
  }
  return [...cells, cell.trim()];
}

const COLUMN: Record<string, RegExp> = {
  date: /^(date|booking date|value date|created|completed|posted|transaction date|buchungstag|التاريخ|تاريخ)/i,
  description: /^(description|details|narrative|reference|merchant|memo|payee|text|البيان|الوصف|التفاصيل)/i,
  credit: /^(credit|money in|paid in|deposit|received|دائن|إيداع|ايداع|وارد)/i,
  debit: /^(debit|money out|paid out|withdrawal|spent|مدين|سحب|صادر)/i,
  amount: /^(amount|net amount|value|betrag|المبلغ|القيمة)/i,
  currency: /^(currency|ccy|cur|waehrung|währung|العملة)/i,
  direction: /^(type|direction|dr\/cr|cr\/dr|النوع|الاتجاه)/i,
};
const directionWord = (s: string): "in" | "out" | null =>
  /\b(in|cr|credit|received|incoming)\b|وارد|إيداع|دائن/i.test(s) ? "in" : /\b(out|dr|debit|sent|outgoing|fee)\b|صادر|سحب|مدين/i.test(s) ? "out" : null;

function readTable(lines: string[], ask: (q: string) => void): Line[] | null {
  for (const sep of [",", ";", "\t", "|"]) {
    const h = lines.findIndex((l) => {
      const cells = splitRow(l, sep);
      return cells.some((c) => COLUMN.date!.test(c)) && cells.some((c) => COLUMN.amount!.test(c) || COLUMN.credit!.test(c)) && cells.length > 2;
    });
    if (h < 0) continue;
    const head = splitRow(lines[h]!, sep);
    const col = Object.fromEntries(Object.entries(COLUMN).map(([k, re]) => [k, head.findIndex((c) => re.test(c))])) as Record<string, number>;
    const headCurrency = currencyIn(lines[h]!) ?? currencyIn(lines.slice(0, h).join(" "));
    const order = dayOrder(lines.slice(h + 1));
    const rows: Line[] = [];
    for (let i = h + 1; i < lines.length; i++) {
      const cells = splitRow(lines[i]!, sep);
      const at = (k: string) => (col[k]! >= 0 ? cells[col[k]!] ?? "" : "");
      if (cells.length < 3 || SKIP.test(lines[i]!)) continue;
      const date = dateIn(at("date"), order);
      if (!date) continue;
      const credit = numbersIn(at("credit"))[0], debit = numbersIn(at("debit"))[0], amount = numbersIn(at("amount"))[0];
      const n = credit && Number(credit.value) ? credit : debit && Number(debit.value) ? debit : amount;
      if (!n) continue;
      if (date.iso === null) ask(`Is ${date.raw} day first or month first?`);
      const currency = at("currency") ? currencyIn(at("currency")) : n.currency ?? currencyIn(at("amount") + at("credit") + at("debit")) ?? headCurrency;
      if (!currency) ask(`Which currency is ${n.value}?`);
      rows.push({
        date: date.iso, description: at("description"), amount: n.value, currency, sourceLine: i,
        direction: n === credit ? "in" : n === debit ? "out" : directionWord(at("direction")) ?? (n.negative ? "out" : "in"),
      });
    }
    return rows;
  }
  return null;
}

const isReceipt = (text: string) => /\b(receipt|cash|cashier|vat no|till|change due|thank you)\b|إيصال|ايصال|فاتورة ضريبية|شكرا/i.test(text);
const OUTGOING = /\b(fee|charge|payment to|paid to|purchase|subscription|card|withdrawal|debit|refund to|rent)\b|رسوم|عمولة|شراء|سحب|اشتراك/i;
const INCOMING = /\b(from|received|incoming|payout|credit|invoice|deposit)\b|وارد|إيداع|تحويل من|دفعة/i;

function readStatement(lines: string[], country: CountryCode, ask: (q: string) => void): Line[] {
  const order = dayOrder(lines);
  const all = lines.join("\n");
  const headCurrency = currencyIn(/(?:currency|account|العملة|الحساب)[^\n]*/i.exec(all)?.[0] ?? "") ?? currencyIn(all.replace(/\$(?!\w)/g, ""));
  const hasBalance = /\bbalance\b|الرصيد/i.test(all.replace(/(opening|closing) balance[^\n]*/gi, ""));
  const suspicious = new Set(scanForInstructions(all).map((f) => f.line));
  const rows: Line[] = [];
  lines.forEach((raw, i) => {
    if (SKIP.test(raw) || suspicious.has(i)) return;
    const date = dateIn(raw, order);
    if (!date || date.start > 14) {
      // A wrapped description continues the row above it.
      const last = rows.at(-1);
      if (last && last.sourceLine === i - 1 - (last.description.match(/\u2028/g) ?? []).length && raw.trim() && !numbersIn(raw).some((n) => /\./.test(n.value))) last.description += `\u2028${raw.trim()}`;
      return;
    }
    const rest = `${" ".repeat(date.end)}${toAsciiDigits(raw).slice(date.end)}`;
    const kept = `${" ".repeat(date.end)}${raw.slice(date.end)}`;
    const nums = numbersIn(kept).filter((n) => /\.\d{2,3}$/.test(n.value) || n.currency);
    if (!nums.length) return;
    const n = hasBalance && nums.length > 1 ? nums.at(-2)! : nums.at(-1)!;
    const description = rest.slice(date.end, n.at).replace(/\s+/g, " ").trim();
    const currency = n.currency ?? headCurrency ?? (/\$/.test(raw) && country === "US" ? "USD" : null);
    if (date.iso === null) ask(`Is ${date.raw} day first or month first?`);
    if (!currency) ask(`Which currency is ${n.value}?`);
    const tail = rest.slice(n.at);
    const direction = n.negative || /\bDR\b/.test(tail) ? "out" : /\+/.test(rest.slice(Math.max(0, n.at - 1), n.at + 2)) || /\bCR\b/.test(tail) ? "in" : OUTGOING.test(raw) ? "out" : INCOMING.test(raw) ? "in" : null;
    if (!direction) ask(`Did ${n.value} come in or go out?`);
    rows.push({ date: date.iso, description, direction, amount: n.value, currency, sourceLine: i });
  });
  return rows.map((r) => ({ ...r, description: r.description.replace(/\u2028/g, " ") }));
}

function readReceipt(lines: string[], country: CountryCode, ask: (q: string) => void): Line[] {
  const suspicious = new Set(scanForInstructions(lines.join("\n")).map((f) => f.line));
  const order = dayOrder(lines);
  const dates = lines.map((l) => dateIn(l, order)).filter((d) => d !== null);
  const totals = lines.map((l, i) => ({ l, i })).filter(({ l, i }) => TOTAL.test(l) && !SKIP.test(l) && !suspicious.has(i));
  const pick = totals.map((t) => ({ ...t, n: numbersIn(t.l).at(-1) })).filter((t) => t.n).at(-1);
  if (!pick?.n) return [];
  const all = lines.filter((_, i) => !suspicious.has(i)).join("\n");
  const currency = pick.n.currency ?? currencyIn(all.replace(/\$(?!\w)/g, "")) ?? (/\$/.test(all) && country === "US" ? "USD" : null);
  if (!dates[0]) ask("What is the date on this receipt?");
  else if (dates[0].iso === null) ask(`Is ${dates[0].raw} day first or month first?`);
  if (!currency) ask(`Which currency is ${pick.n.value}?`);
  return [{ date: dates[0]?.iso ?? null, description: titleOf(lines) ?? "Receipt", direction: "out", amount: pick.n.value, currency, sourceLine: pick.i }];
}

/** The first line that reads like a name: no date, no label, amounts cut off. */
function titleOf(lines: string[]): string | null {
  return lines.filter((l) => !dateIn(l, "dmy")).map((l) => l.replace(/\s[\d.,]+\s*$/, "").replace(/[|*_#=~-]+/g, " ").replace(/\s+/g, " ").trim())
    .find((l) => (l.match(/[A-Za-z\u0621-\u064A]/g) ?? []).length >= 4 && !/synthetic|sample|عينة|نموذج|receipt|statement|كشف|إيصال|\bdate\b|التاريخ|total|الإجمالي/i.test(l)) ?? null;
}

export class MockProvider implements Provider {
  readonly name: string;
  readonly model = "rule-based-reader";
  readonly mode = "mock" as const;
  /** Invented prices, only there to make the meter move. */
  readonly price = { input: 1_000_000n, output: 5_000_000n };
  readonly #options: MockOptions;
  #calls = 0;

  constructor(options: MockOptions = {}) {
    this.name = options.name ?? "offline-mock";
    this.#options = options;
  }

  async complete(request: ProviderRequest): Promise<ProviderReply> {
    this.#calls += 1;
    if (this.#calls <= (this.#options.failFirst ?? 0)) throw new ProviderError("transient", "simulated outage");
    const text = this.#options.alwaysInvalid ? '{"kind":"statement","approved":true}' : this.#read(request);
    // Four characters a token is a rule of thumb, used only for the simulated meter.
    const chars = request.system.length + request.documentText.length + (request.repair ? request.repair.previous.length + request.repair.errors.join().length : 0);
    return { text, inputTokens: Math.ceil(chars / 4), outputTokens: Math.ceil(text.length / 4) };
  }

  #read(request: ProviderRequest): string {
    const lines = request.documentText.split("\n");
    const questions: string[] = [];
    const ask = (q: string) => { if (!questions.includes(q)) questions.push(q); };
    let kind: "statement" | "receipt" | "payout" = "statement";
    let rows = readTable(lines, ask);
    if (!rows) {
      const statement = readStatement(lines, request.country, ask);
      const text = request.documentText;
      if (isReceipt(text) || statement.length === 0) {
        questions.length = 0;
        kind = "receipt";
        rows = readReceipt(lines, request.country, ask);
      } else rows = statement;
      if (/\bpayout\b|إشعار تحويل/i.test(text)) kind = "payout";
    }
    const first = !request.repair;
    const out = rows.map((r) => {
      if (!first || r.amount === null || r.sourceLine === null) return r;
      const printed = numbersIn(lines[r.sourceLine]!).find((n) => n.value === r.amount && !n.plain);
      if (!printed) return r;
      const token = /\d[\d.,' ]*\d|[٠-٩][٠-٩٫٬.,]*/g;
      const asPrinted = lines[r.sourceLine]!.match(token)?.find((t) => readNumber(toAsciiDigits(t))?.value === r.amount);
      return { ...r, amount: asPrinted ?? r.amount };
    });
    return JSON.stringify({ kind, issuer: titleOf(lines), lines: out, questions });
  }
}
