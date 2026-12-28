/**
 * The iPhone screens as drawings, for the canvas and the frames. They are not pictures of a running app: nobody has compiled the screens yet.
 * Each function follows one SwiftUI file line by line, with the app's own sentences, its colours and the answers of the real server about the
 * sample people. The type and the icons are the web app's, because Apple's may be used only in Apple's own tools.
 */
import { readFile } from "node:fs/promises";
import { type CountryCode, type Currency, convert, money, parseDecimal, parseRate, subtract, toDecimal } from "@ledger/domain";
import { NO_CHOICE, figureOf, rulesFor } from "@ledger/domain/rules";
import { pageImage } from "@ledger/files/to-text";

export type Lang = "ar" | "en";
const COUNTRY = { ar: "EG", en: "GB" } as const satisfies Record<Lang, CountryCode>;
const root = new URL("../../../", import.meta.url), app = new URL("mobile/ios/Ledger/", root);
const read = (path: string, from = root) => readFile(new URL(path, from), "utf8");

/* The app's own words, taken out of its source. A sentence that is missing there stops the drawing. */
const source = await read("Sources/LedgerCore/Text/Message.swift", app), text = (s: string) => JSON.parse(`"${s.replace(/\\u\{(\w+)\}/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))}"`) as string;
const KEYS = new Map([...source.matchAll(/case (\w+) = "([\w.]+)"/g)].map((m) => [m[2]!, m[1]!]));
const WORDS = new Map([...source.matchAll(/case ((?:\.\w+(?:,\s*)?)+): \("((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)"\)/g)].flatMap((m) => m[1]!.split(/,\s*/).map((c) => [c.slice(1), { en: text(m[2]!), ar: text(m[3]!) }] as const)));
const NOTES = new Map([...(await read("Sources/LedgerCore/Text/RuleNotes.swift", app)).matchAll(/"((?:[^"\\]|\\.)*)":\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => [text(m[1]!), text(m[2]!)]));
const DISCLAIMER = /public let disclaimer = "([^"]+)"/.exec(await read("Sources/LedgerCore/Text/Wording.swift", app))![1]!;

const ICONS = ["triangle-alert", "wifi-off", "circle-question-mark", "camera", "image", "folder", "square-pen", "clock", "file", "circle", "check", "circle-check", "badge-check", "list", "file-text", "book-open", "calendar", "user", "chevron-right", "chevron-left", "chevron-down", "square-arrow-out-up-right"] as const;
const drawn = new Map(await Promise.all(ICONS.map(async (n) => [n, (await read(`node_modules/lucide-static/icons/${n}.svg`)).replace(/<!--[\s\S]*?-->/, "").replace(/<svg[\s\S]*?>/, '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">').trim()] as const)));
const icon = (name: (typeof ICONS)[number], cls = "") => drawn.get(name)!.replace('class="i"', `class="i ${cls}"`);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The parts of `Parts.swift`, `Theme.swift` and `Wording.swift` in one language. */
function kit(lang: Lang) {
  const country = COUNTRY[lang], locale = lang === "ar" ? "ar-EG-u-nu-latn-ca-gregory" : "en-GB";
  const t = (name: string, values: Record<string, string> = {}) => {
    const words = WORDS.get(name)?.[lang];
    if (words === undefined) throw new Error(`The app has no sentence called ${name}`);
    return esc(words).replace(/\{(\w+)\}/g, (all, k: string) => values[k] ?? all);
  };
  const ltr = (s: string) => `<bdi dir="ltr">${esc(s)}</bdi>`, natural = (s: string) => `<bdi>${esc(s)}</bdi>`;
  const amount = (value: string, currency: string, out = false) => ltr(`${out ? "\u2212" : ""}${value.replace(/^-/, "\u2212").replace(/\B(?=(\d{3})+(?!\d))(?<!\.\d*)/g, ",")} ${currency}`);
  const day = (iso: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
  const row = (html: string, link = false) => `<li${link ? ' class="link"' : ""}><div>${html}</div>${link ? icon("chevron-right", "flip soft") : ""}</li>`;
  const soft = (html: string, cls = "") => `<p class="soft ${cls}">${html}</p>`, title = (html: string) => `<h2>${html}</h2>`;
  const problem = (html: string) => `<p class="label">${icon("triangle-alert", "stop")}<span>${html}</span></p>`;
  return {
    lang, country, t, ltr, natural, amount, day, row, soft, title, problem,
    key: (k: string) => t(KEYS.get(k) ?? k), place: esc(new Intl.DisplayNames(locale, { type: "region" }).of(country)!),
    /** Text that a rule file has in both languages. */ both: (w: { en: string; ar: string }) => esc(w[lang]),
    note: (english: string) => esc(lang === "ar" ? NOTES.get(english) ?? english : english),
    time: (iso: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: lang === "ar" ? "Africa/Cairo" : "Europe/London" }).format(new Date(iso)),
    month: (iso: string) => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}-01T00:00:00Z`)),
    year: (y: number) => (country === "GB" ? ltr(`${y}/${String(y + 1).slice(2)}`) : String(y)),
    comma: lang === "ar" ? "، " : ", ",
    pair: (label: string, value: string, strong = false) => `<div class="pair"><span class="soft">${label}</span><span class="${strong ? "strong" : ""}">${value}</span></div>`,
    label: (name: (typeof ICONS)[number], html: string, cls = "") => `<p class="label ${cls}">${icon(name)}<span>${html}</span></p>`,
    main: (html: string) => `<span class="main">${html}</span>`, quiet: (html: string, cls = "") => `<span class="quiet ${cls}">${html}</span>`,
    ruled: (label: string, value: string, o: { note?: string; copied?: boolean } = {}) => `<div class="ruled ${o.copied ? "copied" : ""} ${o.note ? "need" : ""}"><small>${label}</small><p>${value}</p><hr>${o.note ? `<small class="stop">${o.note}</small>` : ""}${o.copied ? `<small>${t("lineCopied")}</small>` : ""}</div>`,
    segmented: (options: string[], chosen: number | null) => `<span class="segmented">${options.map((o, i) => `<b class="${i === chosen ? "on" : ""}">${o}</b>`).join("")}</span>`,
    notice: (sample = false) => row(`<div class="notice">${lang === "ar" ? `<p class="strong">${t("notice")}</p>` : ""}<p dir="ltr" lang="en" class="${lang === "ar" ? "" : "strong"}">${esc(DISCLAIMER)}</p>${sample ? soft(t("appSample")) : ""}</div>`),
  };
}
type Kit = ReturnType<typeof kit>;
type Tab = "overview" | "documents" | "ledger" | "dates" | "account";

function phone(k: Kit, o: { title?: string; back?: string; tab?: Tab; badge?: number }, rows: string[]): string {
  const TABS: [Tab, (typeof ICONS)[number], string][] = [["overview", "list", "navOverview"], ["documents", "file-text", "navDocuments"], ["ledger", "book-open", "navLedger"], ["dates", "calendar", "navCalendar"], ["account", "user", "accountTitle"]];
  return `<figure class="drawing"><div class="phone"><div class="status" dir="ltr" aria-hidden="true"><b>9:41</b><i></i></div>
  <header class="${o.title || o.back ? "" : "bare"}">${o.back ? `<span class="back">${icon("chevron-left", "flip")}${o.back}</span>` : ""}<h1>${o.title ?? ""}</h1></header>
  <ul class="paper">${rows.join("")}</ul>
  ${o.tab ? `<nav>${TABS.map(([id, i, name]) => `<span class="${id === o.tab ? "on" : ""}">${icon(i)}${id === "documents" && o.badge ? `<em>${o.badge}</em>` : ""}<small>${k.t(name)}</small></span>`).join("")}</nav>` : ""}<div class="home" aria-hidden="true"></div></div><figcaption dir="ltr" lang="en">A drawing made from the source of the screen. The app has not been compiled yet.</figcaption></figure>`;
}

const proposed = (k: Kit, l: any) => `<div class="pair"><span class="carbon">${k.natural(l.description)}</span>${l.amount && l.currency ? `<span class="carbon strong">${k.amount(l.amount, l.currency, l.direction === "out")}</span>` : `<span class="stop">${k.t(l.amount ? "blankCurrency" : "overBlank")}</span>`}</div>
  ${k.soft(`${l.date ? k.day(l.date) : k.t("blankDate")}${k.comma}${l.direction ? direction(k, l.direction) : k.t("blankDirection")}`, "foot")}`;
const direction = (k: Kit, d: string) => k.t(d === "in" ? "fieldIn" : "fieldOut");
function deadline(k: Kit, d: any, today: string): string {
  const days = Math.round((Date.parse(d.date) - Date.parse(today)) / 86_400_000);
  const left = days === 0 ? "calToday" : days === 1 ? "calDaysOne" : k.lang === "ar" && days === 2 ? "calDaysTwo" : k.lang === "ar" && days % 100 >= 3 && days % 100 <= 10 ? "calDaysFew" : "calDaysOther";
  return `<div class="pair"><span class="strong">${k.day(d.date)}</span><span class="soft">${k.t(left, { n: String(days) })}</span></div><p>${k.both(d.name)}</p>${k.soft(k.both(d.when), "foot")}
    ${d.movedFrom ? k.soft(k.t("calMoved", { date: k.day(d.movedFrom) }), "foot") : ""}${k.soft(k.t("calYear", { year: k.year(d.taxYear) }), "foot")}${d.confidence === "unconfirmed" ? `<p class="stop foot">${k.t("calUnconfirmed")}</p>` : ""}`;
}
const checked = (k: Kit, c: any) => k.label(c.state === "checked" ? "badge-check" : "circle-question-mark", k.key(`check.${c.state}`), `foot ${c.state === "checked" ? "good" : "stop"}`);

/** One line of the sample pages that waits and needs a rate, and what the server's own arithmetic makes of it. */
const EXAMPLE = { ar: { file: "d10-statement-arabic.pdf", line: 2, rate: "50.25" }, en: { file: "d02-semicolon-eur.csv", line: 2, rate: "0.868" } } as const;
function preview(country: CountryCode, setAside: any, line: any, rate: string) {
  const { rules } = rulesFor(country, setAside.taxYear), home = rules.currency, amount = parseDecimal(line.amount, line.currency as Currency);
  const fx = { id: "", base: amount.currency, quote: home, ...parseRate(rate), source: "SAMPLE", isSample: true, asOf: line.date, capturedAt: line.date };
  const landed = convert(amount, fx), receipts = parseDecimal(setAside.receipts, home), expenses = parseDecimal(setAside.expenses, home);
  const before = figureOf(rules, NO_CHOICE, receipts, expenses).worked!.total, after = figureOf(rules, NO_CHOICE, money(receipts.minor + landed.minor, home), expenses).worked!.total;
  return { home: toDecimal(landed), change: toDecimal(subtract(after, before)), total: toDecimal(after), currency: home };
}

export const SCREENS = [
  ["welcome", "Welcome"], ["sign-up", "Create an account"], ["recovery-code", "The recovery code, shown once"], ["overview", "Overview"], ["documents", "Documents, two pages waiting on the phone with no connection"],
  ["page", "One page and what was copied from it"], ["line-editing", "A line, copied and not checked"], ["line-confirmed", "The line confirmed, before it is locked"], ["ledger", "Ledger"], ["entry", "One entry and its rate"],
  ["set-aside", "Set aside"], ["dates", "Dates"], ["account", "Account"], ["failed", "A screen that could not load"],
] as const;
export type ScreenId = (typeof SCREENS)[number][0];

export async function drawScreens(lang: Lang): Promise<Record<ScreenId, string>> {
  const k = kit(lang), { t, row, soft, title, pair, amount, natural, ltr, day } = k, d = JSON.parse(await read(`Tests/LedgerCoreTests/Fixtures/sample-${k.country}.json`, app));
  const home = d.me.homeCurrency as string, o = d.overview, s = d.setAside, today = o.today as string;
  const ex = EXAMPLE[lang], page = d.pages.find((p: any) => p.fileName === ex.file), line = page.reading.lines[ex.line], p = preview(k.country, s, line, ex.rate);
  const entries = d.entries.entries.filter((e: any) => e.description !== "Sample entry"), entry = entries.find((e: any) => e.check && e.fx.source !== "IDENTITY") ?? entries.find((e: any) => e.fx.source !== "IDENTITY");
  const file = page.fileName.endsWith(".csv") ? `<pre dir="ltr">${esc(page.reading.text)}</pre>` : `<img class="sheet" alt="" src="data:image/png;base64,${(await pageImage(await readFile(new URL(`evals/fixtures/${page.fileName}`, root)), 1))!.toString("base64")}">`;
  const languages = row(pair(t("langPick"), lang === "ar" ? "العربية" : "English"));
  const link = (html: string, cls = "") => row(`<p class="${cls}">${html}</p>`, true);
  const field = (label: string, value = "", opt = {}) => row(k.ruled(label, value, opt));
  const pageRow = (x: any) => {
    const state = x.lines === null ? "unread" : x.lines === 0 ? "unreadable" : x.done === x.lines ? "locked" : "waiting", look = { unread: ["file", "soft"], unreadable: ["triangle-alert", "stop"], waiting: ["circle", "carbon"], locked: ["check", "strong"] } as const;
    return row(`<p>${natural(x.fileName)}</p>${soft(`${t(x.mediaType === "text/csv" ? "kindCsv" : x.mediaType === "application/pdf" ? "kindPdf" : "kindPhoto")}${k.comma}${day(x.uploadedAt)}`, "foot")}${k.label(look[state][0], t(({ unread: "docsToread", unreadable: "docsNothing", waiting: "docsWaiting", locked: "docsLocked" } as const)[state]), `foot ${look[state][1]}`)}${x.lines ? soft(t("docsCount", { done: String(x.done), all: String(x.lines) }), "foot") : ""}`, true);
  };
  const waiting = [["IMG_2041.jpg", "2026-12-23T07:12:00Z"], ["IMG_2042.jpg", "2026-12-23T07:13:00Z"]] as const;
  const rateFields = field(t("lineRateValue", { quote: ltr(home), base: ltr(line.currency) }), ltr(ex.rate)) + field(t("lineRateSource"), "SAMPLE") + field(t("ledgerAsof"), day(line.date));
  const screens: Record<ScreenId, string> = {
    welcome: phone(k, {}, [row(`<div class="tall"><h1 class="big">${t("appName")}</h1>${soft(t("homeSub"))}</div>`), link(t("authSignin")), link(t("authSignup")), link(t("authInvited")), link(t("authRecover")), languages, k.notice(true)]),
    "sign-up": phone(k, { title: t("authSignup"), back: t("appName") }, [row(`${pair(t("countryPick"), k.place)}${soft(t("authCountryNote"), "foot")}`), field(t("authName"), esc(d.me.name)), field(t("authEmail"), ltr(d.me.email)), row(`${k.ruled(t("authPassword"), "••••••••••••••••")}${soft(t("authPasswordRule"), "foot")}`), row(soft(t("authNomail"), "foot")), row(k.main(t("authSignup"))), row(soft(t("appSample"), "foot"))]),
    "recovery-code": phone(k, {}, [row(`<div class="tall"><h2 class="mid">${t("codeTitle")}</h2><p>${t("codeNote")}</p></div>`), row(`<p class="code" dir="ltr">7QK2M-X9D4T-HB6RW-3NZ8E</p>${k.quiet(t("commonCopy"))}`), row(k.main(t("codeSaved")))]),
    overview: phone(k, { title: t("navOverview"), tab: "overview" }, [
      row(`<h2 class="mid">${t(o.waiting.count === 1 ? "overWaitOne" : "overWaitOther", { n: String(o.waiting.count) })}</h2>${soft(t("overSub", { year: k.year(s.taxYear) }))}`), row(soft(t("fieldsNote"), "foot")),
      ...o.waiting.lines.map((w: any) => row(proposed(k, w.fields), true)), ...(o.waiting.count > o.waiting.lines.length ? [row(soft(t("overMore", { n: String(o.waiting.count - o.waiting.lines.length) })))] : []),
      ...(o.questions ? [row(k.label("circle-question-mark", t("overQuestions", { n: String(o.questions) }), "stop"))] : []), ...(o.pages.unreadable ? [row(k.problem(t("overUnreadable", { n: String(o.pages.unreadable) })))] : []),
      row(`${title(t("overAside"))}<p class="huge">${amount(s.setAside, s.currency)}</p>${soft(t("overOf", { amount: amount(s.receipts, s.currency) }))}${soft(t("setRates"), "foot")}`), link(t("overDetail")),
      row(title(t("overIncome"))),
      ...o.income.rows.map((r: any) => row(`<div class="pair"><span>${amount(r.original, r.currency)}</span>${r.currency === home ? "" : `<span class="strong">${amount(r.home, home)}</span>`}</div><p class="fold">${t("overFigures")}${icon("chevron-down")}</p>`)),
      row(title(t("overDates"))), ...o.deadlines.map((x: any) => row(deadline(k, x, today))), row(k.quiet(t("overDatesAll"))),
      row(`${title(t("overFx"))}${soft(t("overFxNote"), "foot")}`), ...o.conversions.map((c: any) => row(`<div class="pair"><span>${amount(c.amount.amount, c.amount.currency, c.direction === "out")}</span><span class="strong">${amount(c.home.amount, c.home.currency, c.direction === "out")}</span></div>${soft(`${day(c.date)}${k.comma}${ltr(c.rate)}${k.comma}${natural(c.source)}`, "foot")}`)), row(k.quiet(t("overFxAll"))), k.notice(true)]),
    documents: phone(k, { title: t("docsTitle"), tab: "documents", badge: 2 }, [
      row(`${soft(t("docsSub"))}<span class="main">${icon("camera")}${t("docsCamera")}</span><span class="quiet">${icon("image")}${t("docsLibrary")}</span><span class="quiet">${icon("folder")}${t("docsFiles")}</span>`), row(k.label("square-pen", t("docsByhand")), true),
      row(`${title(t("docsPhone"))}${soft(t("docsPhoneNote"), "foot")}`), ...waiting.map(([name, at]) => row(`<p>${ltr(name)}</p>${soft(k.time(at), "foot")}${k.label("clock", t("queueWaiting"), "soft")}${k.quiet(t("queueRemove"), "stop")}`)), row(k.quiet(t("queueSend"))),
      row(title(t("docsServer"))), row(`${k.label("wifi-off", `${t("errOffline")}. ${t("commonStale")}`.replace("..", "."), "soft foot")}${k.quiet(t("commonRetry"))}`), ...d.documents.documents.map(pageRow)]),
    page: phone(k, { title: ltr(page.fileName), back: " " /* no room for a name beside a long title, so the system shows the arrow alone */, tab: "documents" }, [
      row(`${title(t("docsPaper"))}${file}${soft(t("docsKeep", { date: day(page.deleteAfter) }), "foot")}`), row(title(t("fieldsTitle"))), row(soft(t("fieldsNote"), "foot")),
      ...page.reading.lines.map((l: any) => (l.entryId ? row(`<p>${natural(l.description)}</p>${k.label("check", t("actLocked"), "foot strong")}`) : row(proposed(k, l), true))), row(soft(t("docsSettled"), "foot")), row(`<p class="fold strong">${t("traceTitle")}${icon("chevron-down")}</p>`)]),
    "line-editing": phone(k, { title: t("lineTitle", { n: String(ex.line + 1) }), back: t("docsPaper"), tab: "documents" }, [
      row(soft(t("fieldsNote"), "foot")), field(t("fieldDate"), day(line.date), { copied: true }), field(t("fieldDescription"), natural(line.description), { copied: true }), field(t("fieldDirection"), k.segmented([direction(k, "in"), direction(k, "out")], line.direction === "in" ? 0 : 1), { copied: true }),
      field(t("fieldAmount"), ltr(line.amount), { copied: true }), field(t("fieldCurrency"), ltr(line.currency), { copied: true }), row(title(t("lineRateTitle"))), rateFields, row(soft(t("homeKeeps"), "foot")), row(k.main(t("actConfirm")))]),
    "line-confirmed": phone(k, { title: t("lineTitle", { n: String(ex.line + 1) }), back: t("docsPaper"), tab: "documents" }, [
      row(`${k.label("circle-check", t("lineConfirmed"), "foot soft")}<p class="third">${natural(line.description)}</p>${soft(`${day(line.date)}${k.comma}${direction(k, line.direction)}`)}<p class="second">${amount(line.amount, line.currency, line.direction === "out")}</p>`), row(title(t("homePreview"))),
      row(pair(t("lineHome"), amount(p.home, p.currency), true)), row(soft(t("lineRate", { amount: amount(line.amount, line.currency), rate: ltr(ex.rate) }))), row(`<p>${t("lineEffect", { amount: amount(p.change, p.currency) })}</p>`), row(pair(t("lineSetaside"), amount(p.total, p.currency))),
      row(soft(`${t("calYear", { year: k.year(s.taxYear) })}. ${t("setRates")}`, "foot")), k.notice(), row(`${k.main(t("actLock"))}${k.quiet(t("actEdit"))}`)]),
    ledger: phone(k, { title: t("ledgerTitle"), tab: "ledger" }, [row(soft(t("ledgerSub"))), ...entries.map((e: any) => row(`<div class="${e.replaced ? "old" : ""}"><div class="pair"><span>${natural(e.description)}</span><span class="strong">${amount(e.home.amount, e.home.currency, e.direction === "out")}</span></div>${soft(e.amount.currency === e.home.currency ? day(e.date) : `${day(e.date)}${k.comma}${amount(e.amount.amount, e.amount.currency, e.direction === "out")}`, "foot")}${e.replaced ? soft(t("ledgerReplaced"), "foot") : e.correctsEntryId ? soft(t("ledgerCorrection"), "foot") : ""}${e.check ? checked(k, e.check) : ""}</div>`, true))]),
    entry: phone(k, { title: t("ledgerEntry"), back: t("ledgerTitle"), tab: "ledger" }, [
      row(`<p class="third">${natural(entry.description)}</p>${soft(`${day(entry.date)}${k.comma}${direction(k, entry.direction)}`)}<p class="second">${amount(entry.home.amount, entry.home.currency, entry.direction === "out")}</p>`), row(title(t("lineRateTitle"))),
      row(pair(t("fieldAmount"), amount(entry.amount.amount, entry.amount.currency, entry.direction === "out"))), row(pair(t("ledgerRate"), ltr(entry.fx.rate))), row(pair(t("ledgerSource"), natural(entry.fx.source))), ...(entry.fx.isSample ? [row(soft(t("ledgerSample"), "foot"))] : []), row(pair(t("ledgerAsof"), day(entry.fx.asOf))),
      ...(entry.fx.reason ? [row(pair(t("ledgerReason"), natural(entry.fx.reason)))] : []), row(pair(t("ledgerCaptured"), k.time(entry.lockedAt))), row(pair(t("ledgerAssist"), entry.readBy ? ltr(entry.readBy) : t("ledgerAssistNone"))), row(title(t("checkTitle"))),
      row(entry.check ? `${checked(k, entry.check)}${entry.check.note ? `<p>${natural(entry.check.note)}</p>` : ""}${soft(entry.check.by ? t("checkBy", { name: natural(entry.check.by), time: k.time(entry.check.at) }) : k.time(entry.check.at), "foot")}` : soft(t("checkNone"))), row(k.quiet(t("ledgerCorrect")))]),
    "set-aside": phone(k, { title: t("overAside"), back: t("navOverview"), tab: "overview" }, [
      row(`<p class="huge">${amount(s.setAside, s.currency)}</p>${soft(t("setSub", { year: k.year(s.taxYear), n: String(s.entries) }))}${soft(t("setRates"), "foot")}`), row(pair(t("setReceipts"), amount(s.receipts, s.currency))), row(pair(t("setExpenses"), amount(s.expenses, s.currency))), row(pair(t("setProfit"), amount(s.profit, s.currency))), row(pair(t("setYours"), amount(s.yours, s.currency), true)), row(title(t("setHow"))),
      ...s.buckets.flatMap((b: any) => [row(pair(k.both(b.name), amount(b.amount, s.currency), true)), ...b.bands.map((x: any) => row(`<div class="band"><p>${x.to ? t("setBand", { from: amount(x.from, s.currency), to: amount(x.to, s.currency) }) : t("setBandtop", { from: amount(x.from, s.currency) })}</p>${soft(t("setShare", { rate: ltr(`${x.basisPoints / 100}%`), amount: amount(x.inBand, s.currency) }))}</div>`))]),
      row(soft(t("setPack", { id: ltr(s.pack.id), version: ltr(s.pack.version) }), "foot")), k.notice()]),
    dates: phone(k, { title: t("calTitle"), tab: "dates" }, [row(soft(t("calFrom", { date: day(d.deadlines.today) }))), ...d.deadlines.deadlines.map((x: any) => row(`${deadline(k, x, d.deadlines.today)}<span class="quiet foot">${icon("square-arrow-out-up-right")}${t("calSource")}: ${natural(x.source.publisher)}</span>${soft(natural(x.source.title), "foot")}${soft(t("setChecked", { date: day(x.source.checkedOn) }), "foot")}`)), row(soft(t("calNoremind"), "foot")), k.notice()]),
    account: phone(k, { title: t("accountTitle"), tab: "account" }, [row(`<p class="third strong">${natural(d.me.name)}</p>${soft(ltr(d.me.email))}`), row(pair(t("countryPick"), k.place)), row(pair(t("accountRegion"), ltr(d.me.region))), languages, row(`<p>${t("accountCsv")}</p>${soft(t("accountCsvNote"), "foot")}${k.quiet(t("accountCsvGet"))}`), link(t("accountInvite")), link(t("accountPassword")), row(k.quiet(t("accountSignout"))), link(t("accountClose"), "stop"), k.notice(true)]),
    failed: phone(k, { title: t("ledgerTitle"), tab: "ledger" }, [row(soft(t("ledgerSub"))), row(`${k.label("wifi-off", t("errOffline"))}${k.quiet(t("commonRetry"))}`)]),
  };
  return screens;
}

/** The phone is as tall as its content, so a drawing shows what a person would scroll to. */
export const CSS = `
.phone{width:390px;min-height:844px;background:#fff;color:#1b2022;display:flex;flex-direction:column;font-size:17px;line-height:1.4;font-variant-numeric:tabular-nums lining-nums;overflow:hidden}
:where(.phone,.phone *){box-sizing:border-box;margin:0;padding:0}:where(.phone h1,.phone h2,.phone b){font-weight:inherit}:where(.phone ul){list-style:none}
.status{display:flex;justify-content:space-between;align-items:center;height:50px;padding:14px 30px 0;font-size:16px}.status b{font-weight:600}.status i{width:25px;height:12px;border:1.5px solid #1b2022;border-radius:4px;box-shadow:inset 0 0 0 1.5px #fff,inset 20px 0 0 0 #1b2022}
.phone header{display:block;position:relative;min-height:44px;padding:8px 100px;text-align:center;border-bottom:1px solid #d3d8d9}.phone header.bare{border:0;min-height:12px;padding:0}.phone header h1{font-size:17px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:28px}
.back{position:absolute;inset-inline-start:8px;top:8px;display:flex;align-items:center;gap:2px;color:#17598a;font-size:15px;line-height:28px;max-width:96px;overflow:hidden;white-space:nowrap}
.paper{flex:1}.paper>li{display:flex;align-items:center;gap:8px;min-height:44px;padding:10px 0;margin-inline:20px;border-bottom:1px solid #d3d8d9}.paper>li>div{flex:1;min-width:0;display:grid;gap:4px}.paper>li:last-child,.paper>li:has(.ruled){border-bottom:0}
.i{width:20px;height:20px;flex:none;fill:none;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round}[dir=rtl] .flip{transform:scaleX(-1)}
.soft{color:#535c60}.stop{color:#a1342b}.good{color:#2b6a4d}.carbon{color:#17598a}.phone .strong{font-weight:600}.foot{font-size:14px;line-height:1.45}
.phone h2{font-size:17px;font-weight:600;padding-top:8px}.phone h2.mid{font-size:22px;line-height:1.3;padding:0}.phone h1.big{font-size:28px;font-weight:600}.phone .huge{font-size:34px;font-weight:600;line-height:1.25}.phone .second{font-size:22px;font-weight:600}.third{font-size:20px}.tall{display:grid;gap:12px;padding:12px 0}
.pair{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:2px 12px}
.label{display:flex;gap:8px;align-items:flex-start}.label .i{margin-top:2px}.foot.label .i{width:17px;height:17px}
.phone .main{display:flex;justify-content:center;align-items:center;gap:8px;min-height:44px;padding:10px 18px;border-radius:6px;background:#17598a;color:#fff;font-weight:600;margin:4px 0}
.quiet{display:inline-flex;align-items:center;gap:8px;min-height:44px;color:#17598a;text-decoration:underline;text-underline-offset:3px;justify-self:start}.quiet.stop{color:#a1342b}
.ruled{display:grid;gap:2px}.ruled small{font-size:14px;color:#535c60}.ruled p{min-height:40px;display:flex;align-items:center;font-weight:600}.ruled hr{border:0;height:1px;background:#87929a}.ruled.copied p{color:#17598a;font-weight:400}.ruled.need hr{background:#a1342b}.ruled small.stop{color:#a1342b}
.segmented{display:flex;width:100%;padding:2px;border-radius:9px;background:#eceeee}.segmented b{flex:1;text-align:center;padding:5px 8px;font-size:15px;border-radius:7px}.segmented .on{background:#fff;box-shadow:0 1px 3px #0000002e}
.notice{font-size:14px;display:grid;gap:6px}.fold{display:flex;justify-content:space-between;align-items:center;min-height:44px;color:#17598a}.band{padding-inline-start:16px;font-size:14px}.old{color:#535c60}.old .pair span{text-decoration:line-through}.old .strong{font-weight:400}
.code{font-family:ui-monospace,'DejaVu Sans Mono',monospace;font-size:19px;font-weight:600!important}.sheet{max-width:100%;max-height:360px;border:1px solid #d3d8d9;justify-self:start}.phone pre{background:#eceeee;padding:8px;font:13px/1.5 ui-monospace,'DejaVu Sans Mono',monospace;overflow:hidden;text-align:left}
.phone nav{display:flex;border:0;border-top:1px solid #d3d8d9;padding-top:7px}.phone nav span{position:relative;flex:1;display:grid;justify-items:center;gap:2px;color:#535c60}nav small{font-size:11px;white-space:nowrap}nav .i{width:23px;height:23px}nav .on{color:#17598a}nav em{position:absolute;top:-3px;inset-inline-start:54%;min-width:18px;height:18px;border-radius:9px;background:#a1342b;color:#fff;font-size:12px;line-height:18px;text-align:center;font-style:normal}
.home{height:28px;display:grid;place-items:center}.home::after{content:"";width:134px;height:5px;border-radius:3px;background:#1b2022}
.drawing{margin:0;width:390px;background:#eceeee}.drawing figcaption{padding:10px 20px;font-size:13px;line-height:1.4;color:#535c60;background:#eceeee}`;
