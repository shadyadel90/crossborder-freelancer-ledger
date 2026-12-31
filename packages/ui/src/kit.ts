import { type Money } from "@ledger/domain";
import type { LineModel } from "./models.ts";
import { type LocalePack, type MessageKey, formatAmount, formatDate, packNote, hasMessage, translate, type Lang } from "@ledger/i18n";

/** What a page gives the views: the language it is in, its icons, and which folds a person has opened. */
export interface Host {
  readonly lang: () => Lang;
  readonly locale: () => LocalePack;
  readonly icons: Readonly<Record<string, string>>;
  readonly open: ReadonlySet<string>;
  /** A question about a line that comes before everything else on it, as markup. Only the web app has one. */
  readonly question?: (l: LineModel) => string | null;
  /** What stands above the fields of a rate, as markup. Only the web app has a rate to offer. */
  readonly offer?: (line: number) => string;
  /** The currencies this person uses, home first. The picker starts with them. */
  readonly currencies?: () => readonly string[];
}

/** Everything that did not come from the source goes through here before it meets markup. */
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Share of a whole as a CSS percentage. Only for drawing: no amount is taken from it. */
export const share = (part: bigint, whole: bigint) => (whole <= 0n || part <= 0n ? 0 : Number((part * 10_000n) / whole) / 100);
/** Eastern digits typed on an Arabic keyboard mean the same number. */
export const toLatinDigits = (s: string) => s.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace("٫", ".");

export function createKit(host: Host) {
  const t = (key: MessageKey, values?: Record<string, string | number>) => translate(host.locale(), key, values);
  const icon = (name: string, cls = "") => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${host.icons[name]}</svg>`;
  const ltr = (s: string) => `<bdi dir="ltr">${esc(s)}</bdi>`;
  const code = (s: string) => `<pre class="code" dir="ltr" tabindex="0">${esc(s)}</pre>`;
  return {
    t, icon, ltr, code,
    /** A refusal in the language on screen. A code this page does not know reads as a failure of the server. */
    problem: (refusal: string, seconds = 0) => { const key = `err.${refusal}`; return t((hasMessage(key) ? key : "err.INTERNAL") as MessageKey, { n: seconds }); },
    /** Amounts are always read left to right, with their currency code, whatever surrounds them. */
    amount: (m: Money, sign = false) => `<bdi dir="ltr" class="amt">${sign && m.minor > 0n ? "+" : ""}${formatAmount(m)} <span class="cur">${m.currency}</span></bdi>`,
    /** The one large figure of a screen: its decimals are smaller and quieter, and still read as one number. */
    grand: (html: string) => html.replace(/(\d)([.]\d+)(?= <span class="cur">)/, '$1<span class="dec">$2</span>'),
    /** A copied figure is still text. Grouping its digits is for the eye and changes nothing. */
    copied: (value: string, currency: string, minus = false) => `<bdi dir="ltr" class="amt">${minus ? "\u2212" : ""}${esc(value.replace(/^\d+/, (d) => d.replace(/\B(?=(\d{3})+$)/g, ",")))} <span class="cur">${esc(currency)}</span></bdi>`,
    day: (d: string, style?: "full" | "short") => esc(formatDate(host.locale(), d, style)),
    data: (s: string) => `<bdi>${esc(s)}</bdi>`,
    /** Text that the safety rules carry in English, in the language on screen. */
    note: (s: string) => esc(packNote(host.lang(), s)),
    part: (date: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(host.locale().tag, { timeZone: "UTC", ...o }).format(new Date(`${date}T00:00:00Z`)),
    list: (items: readonly string[]) => `<ul class="plain" dir="ltr">${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`,
    fold(id: string, cls: string, title: string, summary: string, body: string): string {
      const mark = cls === "ok" ? "check" : cls === "warn" ? "triangle-alert" : cls === "fail" ? "x" : "circle-dashed";
      return `<li class="${cls}"><details data-fold="${id}" ${host.open.has(id) ? "open" : ""}><summary>${icon(mark, "mark")}<span class="stage">${esc(title)}</span><span class="what">${summary}</span>${icon("chevron-right", "chev flip")}</summary><div class="body">${body}</div></details></li>`;
    },
  };
}
export type Kit = ReturnType<typeof createKit>;
