import icons from "virtual:icons";
import { type ProposedFields, addDays, isIsoDate, parseDecimal, rateToString, toDecimal } from "@ledger/domain";
import type { Level } from "@ledger/domain/rules/browser";
import { type Lang, type MessageKey, countryName, formatDate, hasMessage, localeFor } from "@ledger/i18n";
import { type EntryModel, type LineModel, type RateDraft, type Views, createViews, esc, figureIn, toLatinDigits } from "@ledger/ui";
import { type Offer, offerLine } from "./offer.ts";
import { sameQuestion } from "./same.ts";
import { ApiError, api, speakFor } from "./api.ts";
import { helpViews } from "./help.ts";
import { type Reminders, dueIn, remindViews, tellOnce } from "./remind.ts";
import { changeIn, entryIn, fxIn, overviewIn, sameIn } from "./models.ts";

const VIEWS = ["overview", "ledger", "calendar"] as const;
/** Kept out of the bar, so it stays three: two open from Home, one from the corner, one from the account and one from the set-aside. */
const MORE = ["documents", "setaside", "account", "history", "help"] as const;
type View = (typeof VIEWS)[number] | (typeof MORE)[number];
const DOORS = ["sign-in", "sign-up", "recover", "join"] as const;
type Door = (typeof DOORS)[number];
const NAV_ICON: Record<(typeof VIEWS)[number], string> = { overview: "house", ledger: "book-open", calendar: "calendar" };

interface Me { userId: string; email: string; name: string; role: "owner" | "viewer"; country: string; region: string; homeCurrency: string; /** The ones in the ledger, home first. */ currencies: string[] }
/** A line on its way into the ledger. It lives here until it is locked, so moving between screens loses nothing. */
interface Work extends LineModel { url: string; entryKey?: string; unanswered?: string; /** The entry that this corrects, and the rate it has. */ entryId?: string; rateWas?: RateDraft | null; /** Entries the person said are other payments. */ said?: string[]; rateUsed?: RateDraft | null; /** The published rate for this currency and day. */ offer?: Offer | null; /** What the server was asked about and the person was shown. Only this can be locked. */ shown?: { draft: ProposedFields; rate: RateDraft | null } }
interface Page { documentId: string; fileName: string; mediaType: string; pages: number; deleted: boolean; reading: any | null }

const saved = localStorage.getItem("lang");
const state = {
  lang: (saved === "ar" || saved === "en" ? saved : navigator.language.startsWith("ar") ? "ar" : "en") as Lang,
  me: null as Me | null, view: "overview" as View, door: "sign-in" as Door, docId: null as string | null,
  /** What the current screen shows: its data, or what went wrong. */
  data: null as any, problem: null as ApiError | null, loading: true,
  /** Every country with its level, for the sign-up page. Asked once. */
  countries: null as { code: string; currency: string; level: Level }[] | null, choiceError: null as string | null,
  form: {} as Record<string, string>, formError: null as ApiError | null, busy: null as MessageKey | null,
  recoveryCode: null as string | null, copied: false, note: null as MessageKey | null, uploadError: null as string | null,
  open: new Set<string>(["trace-raw"]), listOpen: false, /** The line on the screen, for each page. */ at: new Map<string, number>(), sheet: 1, /** The entry that is being corrected, and the one that is about to be removed. */ fix: null as Work | null, removing: null as string | null, correctError: null as string | null, asking: null as string | null, invitation: null as { code: string; expiresAt: string } | null, /** The private calendar address, until the person leaves the screen. */ address: null as { url: string; copied: boolean } | null,
  work: new Map<string, Work>(), hand: null as Work | null, lastSource: "",
};
const country = () => state.me?.country ?? "GB";
const locale = () => localeFor(state.lang, country());
const views: Views = createViews({ offer: (line) => { const w = lineAt(String(line)); return w.rate && w.offer ? offerLine(views, line, w.rate, w.offer) : ""; }, question: (l) => sameQuestion(views, state.lang === "ar" ? "،" : ",", l), lang: () => state.lang, locale, icons, open: state.open, currencies: () => state.me?.currencies ?? [] });
const help = helpViews(views, { lang: () => state.lang, locale });
const remind = remindViews(views, { lang: () => state.lang, locale });
const home = () => state.me!.homeCurrency;
const { t, icon, day, data, ltr, problem } = views.kit;
const errorText = (e: ApiError) => problem(e.code === "UNKNOWN_TYPE" ? "NOT_A_PAGE" : e.code, e.wait);
const canWrite = () => state.me?.role === "owner";

/* The way in */
const field = (name: string, label: MessageKey, attrs: string, hint?: MessageKey, bad = false) => `<div class="f ${bad ? "need" : ""}"><label for="${name}">${esc(t(label))}</label><input id="${name}" name="${name}" data-form="${name}" required ${attrs} ${hint ? `aria-describedby="h-${name}"` : ""}>${hint ? `<small id="h-${name}">${esc(t(hint))}</small>` : ""}</div>`;
const CODE = 'autocomplete="off" dir="ltr" maxlength="40" spellcheck="false" autocapitalize="characters"';
const EMAIL = () => field("email", "in.email", 'type="email" autocomplete="username" dir="ltr" maxlength="254"');
const NEW_PASSWORD = (label: MessageKey) => field("password", label, 'type="password" autocomplete="new-password" dir="ltr" minlength="10" maxlength="200"', "up.password.hint");
const submit = (label: MessageKey) => `${state.formError ? `<p class="alert" role="alert">${icon("x")}${esc(errorText(state.formError))}</p>` : ""}<button class="main" id="go" ${state.busy ? "disabled" : ""}>${esc(t(label))}</button>`;

/** Every country by its name in the language on screen, with how far its rules are. */
const places = () => {
  const l = locale(), order = new Intl.Collator(l.tag);
  return (state.countries ?? []).map((c) => ({ ...c, name: countryName(l, c.code) })).sort((a, b) => order.compare(a.name, b.name))
    .map((c) => `<option value="${c.code}" ${state.form.country === c.code ? "selected" : ""}>${esc(`${c.name} (${t(`pick.${c.level}`)})`)}</option>`).join("");
};
async function askCountries(): Promise<void> {
  if (state.countries) return;
  try { state.countries = (await api("GET", "/v1/countries")).countries; } catch (e) { state.formError = e as ApiError; }
  if (!state.me) render();
}

function doorView(): string {
  const forms: Record<Door, () => string> = {
    "sign-in": () => `<h2>${esc(t("in.title"))}</h2><form class="stack" data-send="sign-in">${EMAIL()}${field("password", "in.password", 'type="password" autocomplete="current-password" dir="ltr" maxlength="200"')}${submit("in.go")}</form>
      <p class="links"><a href="#sign-up">${esc(t("in.new"))}</a><a href="#recover">${esc(t("in.forgot"))}</a></p>`,
    "sign-up": () => `<h2>${esc(t("up.title"))}</h2><form class="stack" data-send="sign-up">${field("name", "up.name", 'autocomplete="name" dir="auto" maxlength="80"')}${EMAIL()}${NEW_PASSWORD("in.password")}
      <div class="f"><label for="country">${esc(t("up.country"))}</label><select id="country" name="country" data-form="country" required aria-describedby="h-country"><option value="">${esc(t("up.place"))}</option>${places()}</select><small id="h-country">${esc(t("up.country.hint"))}</small></div>
      ${submit("up.go")}</form><p class="links"><a href="#sign-in">${esc(t("up.have"))}</a><a href="#join">${esc(t("join.have"))}</a></p>`,
    join: () => `<h2>${esc(t("join.title"))}</h2><p>${esc(t("join.why"))}</p><form class="stack" data-send="join">${field("code", "join.code", CODE)}${field("name", "up.name", 'autocomplete="name" dir="auto" maxlength="80"')}${EMAIL()}${NEW_PASSWORD("in.password")}${submit("join.go")}</form>
      <p class="links"><a href="#sign-in">${esc(t("up.have"))}</a></p>`,
    recover: () => `<h2>${esc(t("back.title"))}</h2><form class="stack" data-send="recover">${EMAIL()}${field("code", "back.code", CODE)}${NEW_PASSWORD("back.password")}${submit("back.go")}</form>
      <p class="links"><a href="#sign-in">${esc(t("in.title"))}</a></p>`,
  };
  const card = state.recoveryCode ? `<h2 tabindex="-1">${esc(t("code.title"))}</h2><p>${esc(t("code.why"))}</p><p class="code-slip" dir="ltr" id="recovery-code">${esc(state.recoveryCode)}</p>
    <div class="acts"><button id="copy" class="plainbtn" data-act="copy">${esc(t(state.copied ? "code.copied" : "code.copy"))}</button><button id="saved" class="main" data-act="saved">${esc(t("code.saved"))}</button></div>` : forms[state.door]();
  return `<header class="door-top"><a class="brand" id="brand" href="#sign-in">${esc(t("app.name"))}</a>${views.langPick()}</header>
  <main id="main"><section class="why"><h1>${esc(t("home.title"))}</h1><p class="lede">${esc(t("home.sub"))}</p><p class="links"><a href="/demo">${esc(t("in.demo"))}</a></p></section>
  <section class="card">${card}</section>${views.notice("app.local")}</main>`;
}

/* The frame, and what every screen shows while it waits or when it cannot */
function shell(content: string): string {
  const at = state.view === "history" ? "account" : ["documents", "setaside", "help"].includes(state.view) ? "overview" : state.view;
  // The line that nobody checked the rules goes only where a real signature stands on the same screen.
  const checked = state.view === "setaside" && !state.loading && !state.problem && state.data?.rules.signed?.sample === false;
  return `${views.top("overview", t("app.name"), views.side({ view: "account", label: "nav.account", icon: "user" }, at))}
${views.nav(VIEWS.map((v) => ({ view: v, label: `nav.${v}` as const, icon: NAV_ICON[v] })), at)}
<main id="main" class="${state.view}${state.view === "overview" ? "" : " inner"}">${content}${views.notice(checked ? "tip.local" : "app.local")}<p class="where">${data(state.me!.name)}${state.lang === "ar" ? "،" : ","} ${esc(countryName(locale(), country()))}</p></main>`;
}
const heading = () => `<div class="head"><h1>${esc(t(`nav.${state.view}`))}</h1></div>`;
const problemView = (e: ApiError) => `${heading()}<div class="state" role="alert"><p class="alert">${icon(e.code === "OFFLINE" ? "wifi-off" : "triangle-alert")}${esc(e.code === "OFFLINE" ? t("state.offline") : e.code === "INTERNAL" ? t("state.failed") : errorText(e))}</p><button id="retry" class="main" data-act="retry">${icon("rotate-cw")}${esc(t("state.retry"))}</button></div>`;
const loadingView = (label: MessageKey = "state.loading") => `<div class="state" aria-busy="true"><p>${esc(t(label))}</p><span class="wait-line"></span></div>`;

/* Pages */
function documentsView(): string {
  const { list, next, page } = state.data as { list: any[]; next: string | null; page: Page | null };
  const adder = canWrite() ? `<div class="adder" data-drop><button id="add" class="main" data-act="pick">${esc(t("docs.add"))}</button><p class="soft">${esc(t("docs.add.hint"))}</p>
    ${state.uploadError ? `<p class="alert" role="alert">${icon("x")}${esc(state.uploadError)}</p>` : ""}</div>` : "";
  const files = list.map((d) => {
    const s = views.pageStatus(d.lines, d.done);
    return `<li><button id="d-${d.documentId}" class="file" data-act="doc" data-v="${d.documentId}" ${d.documentId === page?.documentId ? 'aria-current="true"' : ""}>${icon(d.mediaType === "text/csv" ? "sheet" : d.mediaType === "application/pdf" ? "file-text" : "image")}
      <span><strong>${data(d.fileName)}</strong><small>${day(d.uploadedAt)}</small></span><em class="${s.cls}">${esc(t(s.key))}</em></button></li>`;
  }).join("");
  const side = `<div class="side">${adder}${list.length ? `<ul class="files tile">${files}</ul>${next ? `<button id="older" class="quiet" data-act="older-docs">${esc(t("docs.older"))}</button>` : ""}` : `<p class="soft">${esc(t("docs.empty"))}</p>`}</div>`;
  if (state.busy) return `<div class="docs"><section class="desk">${views.readingNow()}</section></div>`;
  return `${page && !state.listOpen ? "" : views.back("overview", "nav.overview")}<div class="head ${page && !state.listOpen ? "sr" : ""}"><h1>${esc(t("docs.title"))}</h1></div>
  <div class="docs ${page && !state.listOpen ? "" : "listing"}">${side}<section class="desk">${page ? `<button id="back" class="back" data-act="list">${icon("arrow-left", "flip")}${esc(t("docs.back"))}</button>${desk(page)}` : ""}</section></div>`;
}
/** The pictures of the open page, by number. They live in this window and nowhere else, so signing out leaves none in the browser's store. */
const pictures = new Map<number, string>();
let pictured: string | null = null;
function dropPictures(): void { for (const url of pictures.values()) URL.revokeObjectURL(url); pictures.clear(); pictured = null; }
async function picture(page: Page, sheet: number): Promise<void> {
  if (pictured !== page.documentId) { dropPictures(); pictured = page.documentId; }
  if (page.deleted || page.mediaType === "text/csv" || pictures.has(sheet)) return;
  const blob = await fetch(`/v1/documents/${page.documentId}/page?page=${sheet}`).then((r) => (r.ok ? r.blob() : null)).catch(() => null);
  if (blob && pictured === page.documentId && !pictures.has(sheet)) pictures.set(sheet, URL.createObjectURL(blob));
}
function paper(p: Page): string {
  if (p.deleted) return `<p class="alert">${icon("triangle-alert")}${esc(t("docs.gone"))}</p>`;
  const body = p.mediaType === "text/csv" ? `<pre dir="auto" id="csv">${esc(state.data.csv ?? "")}</pre>` : pictures.get(state.sheet) ? `<img src="${pictures.get(state.sheet)}" alt="${esc(t("docs.paper"))}">` : `<p class="alert">${icon("triangle-alert")}${esc(t("docs.nopicture"))}</p>`;
  const pager = p.pages > 1 ? `<div class="pager"><button id="pg-back" class="quiet" data-act="sheet" data-v="-1" ${state.sheet === 1 ? "disabled" : ""}>${esc(t("docs.previous"))}</button><span>${esc(t("docs.of", { n: state.sheet, all: p.pages }))}</span><button id="pg-next" class="quiet" data-act="sheet" data-v="1" ${state.sheet === p.pages ? "disabled" : ""}>${esc(t("docs.next"))}</button></div>` : "";
  return `<figure class="paper" tabindex="0">${body}${pager}<figcaption>${data(p.fileName)}</figcaption></figure>`;
}
function desk(p: Page): string {
  const r = p.reading, lines = r ? (r.lines as any[]).map((l, i) => workOn(p, l, i)) : [];
  const flags = r ? (r.trace as any[]).flatMap((s) => (s.stage === "injection" ? s.detail?.flags ?? [] : [])) : [];
  const model = r && { text: r.text as string, flags, trace: r.trace, lines, at: state.at.get(p.documentId) ?? null, total: state.data.total ?? null };
  const settled = lines.some((l) => l.locked), live = r?.mode === "live";
  const again = !canWrite() || p.deleted ? "" : settled ? `<p class="soft">${esc(t("docs.settled"))}</p>` : `<button id="reread" class="quiet" data-act="read">${esc(t("docs.reread"))}</button>`;
  return `<div class="pair ${p.mediaType === "text/csv" ? "typed" : ""}">
    <div class="fields">${model ? views.readingView(model) : p.deleted ? "" : `<p class="soft">${esc(t("docs.toread"))}</p>${canWrite() ? `<button id="read" class="main" data-act="read">${esc(t("docs.read"))}</button>` : ""}`}
    ${model && !lines.length && canWrite() ? `<a class="plainbtn" href="#ledger" data-act="hand-open" id="hand-from-page">${esc(t("hand.open"))}</a>` : ""}</div>${paper(p)}</div>
  ${model ? `<section class="trace">${views.drawer("how", t("trace.title"), `<p class="soft">${esc(t(live ? "trace.livenote" : "trace.mocknote"))}</p><ol class="steps">${views.traceSteps(model, again, "").join("")}</ol>`, live ? t("trace.live", { name: r.provider }) : t("trace.mock"))}</section>` : ""}`;
}
function workOn(p: Page, l: any, index: number): Work {
  const id = `${p.reading.extractionId}-${index}`, known = state.work.get(id);
  if (known && (known.locked || !l.entryId)) return known; // locked in another window since: the ledger's version counts
  const { date, description, direction, amount, currency } = l, fields: ProposedFields = { date, description, direction, amount, currency };
  const work: Work = { key: `${p.reading.extractionId.slice(0, 8)}-${index}`, index, url: `/v1/extractions/${p.reading.extractionId}/lines/${index}/lock`, proposed: fields, draft: { ...fields }, error: null, checked: null, landing: null, rate: null, locked: false };
  if (l.repeats) work.repeats = true;
  if (l.entryId) {
    // Locked earlier. What was locked is in the ledger, and may differ from what was read here.
    const e = (state.data.locked as Map<string, EntryModel>).get(l.entryId);
    if (e) Object.assign(work, { checked: e, landing: { fx: e.fx, home: e.home, effect: null }, locked: true });
  }
  state.work.set(id, work);
  return work;
}

/* The ledger */
const blankWork = (): Work => {
  const f: ProposedFields = { date: null, description: "", direction: null, amount: null, currency: home() };
  return { key: "hand", index: -1, url: "/v1/entries", entryKey: crypto.randomUUID(), proposed: f, draft: { ...f }, error: null, checked: null, landing: null, rate: null, locked: false };
};
const entryAt = (id: string): EntryModel => (state.data.entries as EntryModel[]).find((e) => e.entryId === id)!;
/** An entry opened for correction: every field as it is in the ledger, and its rate. */
function fixWork(e: EntryModel): Work {
  const f: ProposedFields = { date: e.date, description: e.description, direction: e.direction, amount: toDecimal(e.amount), currency: e.amount.currency };
  const rateWas = e.fx.source === "IDENTITY" ? null : { base: e.fx.base, quote: e.fx.quote, rate: rateToString(e.fx), source: e.fx.source, asOf: e.fx.asOf.slice(0, 10), reason: e.fxReason ?? null, error: null };
  return { key: "fix", index: -2, url: `/v1/entries/${e.entryId}/correct`, entryId: e.entryId, fixes: true, rateWas, proposed: f, draft: { ...f }, error: null, checked: null, landing: null, rate: null, locked: false, editing: true };
}
/** What the owner can do with an entry that counts: put any field right, or take it out. */
function ownerPart(e: EntryModel): string {
  const id = e.entryId, bad = state.correctError;
  if (e.replaced) return "";
  if (state.fix?.entryId === id) return `<div class="fix"><ol class="lines">${views.lineView(state.fix)}</ol><button id="fix-close" class="quiet" data-act="fix-close" data-v="${id}">${esc(t("ledger.cancel"))}</button></div>`;
  if (state.removing === id) return `<div class="fix"><p>${esc(t("remove.what"))}</p><label for="why-${id}">${esc(t("remove.why"))}</label><input id="why-${id}" dir="auto" maxlength="200" autocomplete="off" ${bad ? `aria-invalid="true" aria-describedby="wb-${id}"` : ""}>${bad ? `<small id="wb-${id}" class="bad">${esc(problem(bad))}</small>` : ""}
      <div class="acts"><button id="rg-${id}" class="main" data-act="remove-go" data-v="${id}">${esc(t("remove.go"))}</button><button id="rc-${id}" class="quiet" data-act="remove-stop" data-v="${id}">${esc(t("ledger.cancel"))}</button></div></div>`;
  return `<div class="acts"><button id="fx-${id}" class="plainbtn" data-act="fix" data-v="${id}">${esc(t("ledger.correct"))}</button><button id="rm-${id}" class="plainbtn" data-act="remove" data-v="${id}">${esc(t("remove.open"))}</button></div>`;
}
function ledgerView(): string {
  const { entries, next } = state.data as { entries: EntryModel[]; next: string | null }, h = state.hand;
  const hand = h ? `<section class="hand"><h2>${esc(t("hand.open"))}</h2><p class="soft">${esc(t("hand.why"))}</p>${h.checked ? `<ol class="lines">${views.lineView(h)}</ol>` : views.fieldsForm(h, "confirm-hand")}<button id="hand-close" class="quiet" data-act="hand-close">${esc(t("hand.close"))}</button></section>` : "";
  return `<div class="head"><h1>${esc(t("ledger.title"))}</h1><p>${esc(t("ledger.sub"))}</p></div>
  <div class="tools">${canWrite() && !h ? `<button id="hand-open" class="plainbtn" data-act="hand-open">${esc(t("hand.open"))}</button>` : ""}${entries.length ? `<a class="plainbtn" id="csv-link" href="/v1/entries.csv" download>${esc(t("ledger.csv"))}</a>` : ""}</div>
  ${hand}${entries.length ? views.ledgerList(home(), entries, (e) => `${e.voided ? `<p>${esc(t("ledger.removed"))}: ${data(e.voided.reason)}</p>` : ""}${e.another ? `<p class="soft">${esc(t("same.kept"))}</p>` : ""}${canWrite() ? ownerPart(e) : checkForm(e)}`) : `<div class="state"><p>${esc(t("ledger.empty"))}</p>${canWrite() ? `<a class="main" href="#documents">${esc(t("docs.add"))}</a>` : ""}</div>`}
  ${next ? `<button id="older" class="plainbtn" data-act="older-entries">${esc(t("ledger.older"))}</button>` : ""}`;
}

/** What an accountant can do with an entry: say it was checked, or ask. */
function checkForm(e: EntryModel): string {
  if (e.replaced) return "";
  const id = e.entryId, bad = state.correctError;
  return state.asking === id ? `<div class="fix ask"><label for="ask-${id}">${esc(t("check.note"))}</label><input id="ask-${id}" dir="auto" maxlength="500" autocomplete="off" ${bad ? 'aria-invalid="true"' : ""}>${bad ? `<small class="bad">${esc(problem(bad))}</small>` : ""}
      <div class="acts"><button id="as-${id}" class="main" data-act="ask-send" data-v="${id}">${esc(t("check.send"))}</button><button id="ac-${id}" class="quiet" data-act="ask-stop">${esc(t("ledger.cancel"))}</button></div></div>`
    : `<div class="acts">${e.check?.state === "checked" ? "" : `<button id="ck-${id}" class="plainbtn" data-act="check" data-v="${id}">${icon("check")}${esc(t("check.do"))}</button>`}<button id="aq-${id}" class="plainbtn" data-act="ask" data-v="${id}">${esc(t("check.ask"))}</button></div>`;
}

function peopleView(): string {
  const people = state.data.people as { userId: string; name: string; email: string; role: Me["role"]; joinedAt: string }[], others = people.filter((p) => p.role === "viewer"), inv = state.invitation;
  return `<section class="card wide"><h2>${esc(t("people.title"))}</h2><p class="soft">${esc(t("people.why"))}</p>
    ${others.length ? `<ul class="people">${others.map((p) => `<li><span><strong>${data(p.name)}</strong><small>${ltr(p.email)}<br>${esc(t("people.role.viewer"))}</small></span><button id="end-${p.userId}" class="plainbtn stop" data-act="end-access" data-v="${p.userId}">${esc(t("people.end"))}</button></li>`).join("")}</ul>` : `<p>${esc(t("people.none"))}</p>`}
    ${inv ? `<p>${t("people.code", { date: day(inv.expiresAt) })}</p><p class="code-slip" dir="ltr" id="invitation-code">${esc(inv.code)}</p>` : `<button id="invite" class="plainbtn" data-act="invite">${esc(t("people.invite"))}</button>`}</section>`;
}

function accountView(): string {
  const me = state.me!, d = state.data;
  return `<div class="head"><h1>${esc(t("acct.title"))}</h1><p>${t("ledger.named", { name: data(me.name), date: ltr(me.email) })}</p></div>
  <div class="account">
    <section class="card wide"><p>${esc(countryName(locale(), me.country))}. ${t("acct.where", { region: ltr(me.region) })}. ${esc(t("acct.usage", { n: d.calls }))}.</p><button id="out" class="plainbtn" data-act="sign-out">${esc(t("acct.out"))}</button><a id="to-history" class="plainbtn" href="#history">${esc(t("hist.open"))}</a></section>
    ${canWrite() ? peopleView() : ""}
    <section class="card"><h2>${esc(t("acct.password"))}</h2><p class="soft">${esc(t("acct.password.why"))}</p>
      <form class="stack" data-send="password"><input type="email" autocomplete="username" value="${esc(me.email)}" hidden>${field("current", "acct.current", 'type="password" autocomplete="current-password" dir="ltr" maxlength="200"')}${field("fresh", "back.password", 'type="password" autocomplete="new-password" dir="ltr" minlength="10" maxlength="200"', "up.password.hint")}
      ${d.asked === "password" && state.formError ? `<p class="alert" role="alert">${icon("x")}${esc(errorText(state.formError))}</p>` : ""}${state.note === "acct.changed" ? `<p class="stamp" role="status">${icon("check")}${esc(t("acct.changed"))}</p>` : ""}<button class="main" id="change">${esc(t("acct.change"))}</button></form></section>
    <section class="card"><h2>${esc(t("acct.code"))}</h2><p>${esc(t("acct.code.why"))}</p>
      <form class="stack" data-send="new-code">${field("again", "in.password", 'type="password" autocomplete="off" dir="ltr" maxlength="200"')}${d.asked === "new-code" && state.formError ? `<p class="alert" role="alert">${icon("x")}${esc(errorText(state.formError))}</p>` : ""}<button class="plainbtn" id="new-code">${esc(t("acct.code.go"))}</button></form></section>
    <section class="card"><h2>${esc(t("acct.close"))}</h2><p>${esc(t("acct.close.why"))}</p>
      <form class="stack" data-send="close">${field("leaving", "in.password", 'type="password" autocomplete="off" dir="ltr" maxlength="200"')}${d.asked === "close" && state.formError ? `<p class="alert" role="alert">${icon("x")}${esc(errorText(state.formError))}</p>` : ""}<button class="plainbtn stop" id="close">${esc(t("acct.close.go"))}</button></form></section>
  </div>`;
}

interface Event { seq: number; at: string; action: string; actorKind: string; by: string | null; assistedBy: string | null; detail: Record<string, any> }
/** What changed, as was and is. The event holds ids and figures only, so the words come from here. */
function eventDetail({ action, detail: d }: Event): string {
  const step = (label: string, [was, is]: [unknown, unknown]) => `${label} ${was === null ? esc(t("hist.blank")) : ltr(String(was))} > ${ltr(String(is))}`;
  if (action === "fields.confirmed") return Object.entries(d).map(([f, v]) => (Array.isArray(v) ? step(esc(t(`field.${f}` as MessageKey)), v as [unknown, unknown]) : `${esc(t(`field.${f}` as MessageKey))} ${esc(t("hist.changed"))}`)).join("<br>");
  if (action === "entry.corrected") return step("", d.home);
  if (action === "rate.kept") return `${ltr(`${d.pair} ${d.rate}`)}, ${day(d.day)}${d.reason ? `, ${esc(t("hist.reason"))}` : ""}`;
  if (action === "rules.used") return ltr(d.is);
  if (action === "tax.chosen") return ltr([d.year, d.percent === null ? d.scheme : `${d.percent}%`].filter((x) => x !== null).join(", "));
  if (action === "person.joined") return esc(t(`people.role.${d.role as Me["role"]}`));
  return "";
}
function historyView(): string {
  const { events, next, check: c } = state.data as { events: Event[]; next: number | null; check: { events: number; intact: boolean; brokenAt: number | null; last: string } | null };
  const words = (e: Event) => { const key = `ev.${e.action}`; return esc(t((hasMessage(key) ? key : "ev.other") as MessageKey)); };
  const who = (e: Event) => (e.actorKind === "human" ? (e.by ? data(e.by) : esc(t("ledger.nobody"))) : esc(t(e.actorKind === "staff" ? "hist.staff" : "hist.system")));
  return `<div class="head"><h1>${esc(t("nav.history"))}</h1><p>${esc(t("hist.sub"))}</p></div>
  <section class="card proof"><button id="verify" class="plainbtn" data-act="verify">${esc(t("hist.check"))}</button>${c ? `<p class="${c.intact ? "checked" : "alert"}" role="status">${icon(c.intact ? "check" : "triangle-alert")}<span>${esc(c.intact ? t("hist.intact", { n: c.events }) : t("hist.broken", { n: c.brokenAt! }))}</span></p><p class="soft">${esc(t("hist.last"))}</p>${views.kit.code(c.last)}` : ""}</section>
  <ol class="events">${events.map((e) => `<li><b>${ltr(String(e.seq))}</b><div><strong>${words(e)}</strong><small>${t("ledger.named", { name: who(e), date: day(e.at) })} ${ltr(`${e.at.slice(11, 16)} UTC`)}${e.assistedBy ? `<br>${t("hist.with", { name: ltr(e.assistedBy) })}` : ""}</small></div><p>${eventDetail(e)}</p></li>`).join("")}</ol>
  ${next ? `<button id="older" class="plainbtn" data-act="older-events">${esc(t("hist.older"))}</button>` : ""}`;
}

/** One quiet line on Home, and only while something is left to read. */
const note = () => { const n = (state.data.tips as { away: boolean }[]).filter((s) => !s.away).length; return n ? t("tip.home", { n }) : ""; };

const SCREENS: Record<View, () => string> = {
  overview: () => views.overviewView({ ...state.data, note: note(), due: remind.line(state.data.dates) }, canWrite() ? `<button id="first" class="main" data-act="pick">${esc(t("docs.add"))}</button>` : "", `<a id="n-documents" class="quiet" href="#documents">${esc(t("docs.back"))}</a>`), documents: documentsView, ledger: ledgerView, account: accountView, history: historyView,
  setaside: () => views.setAsideView({ ...state.data, choice: canWrite() ? { error: state.choiceError } : null, more: help.tips(state.data.tips, canWrite()), signed: help.signature(state.data.rules.signed, state.data.rules.version) }),
  help: () => help.screen(state.data, { write: canWrite(), country: country(), code: state.invitation, error: state.formError ? `<p class="alert" role="alert">${icon("x")}${esc(errorText(state.formError))}</p>` : "" }),
  calendar: () => `${views.calendarView(state.data, t("cal.sub.web", { date: day(state.data.today, "full") }), "rem.none")}${state.data.deadlines.length || state.data.reminders.calendar ? remind.part(state.data.reminders, state.address) : ""}`,
};
/** One request, or a few, for each screen. Nothing is kept from the last visit, so a figure is never old. */
const LOADERS: Record<View, () => Promise<any>> = {
  /** The suggestions are one line here. Without them the figure still shows. */
  async overview() { const [o, dates, tips] = await Promise.all([api("GET", "/v1/overview"), near().catch(() => null), api("GET", "/v1/suggestions").then((r) => r.suggestions).catch(() => [])]); return { ...overviewIn(o), dates, tips }; },
  async documents() {
    const [{ documents: list, next }, page] = await Promise.all([api("GET", "/v1/documents"), state.docId ? api<Page>("GET", `/v1/documents/${state.docId}`) : null]);
    return { list, next, page, ...(page ? await besides(page) : {}) };
  },
  async ledger() { const r = await api("GET", "/v1/entries"); return { entries: r.entries.map((e: any) => entryIn(e)), next: r.next }; },
  async setaside() { const [answer, rules, { suggestions: tips }] = await Promise.all([api("GET", "/v1/set-aside"), api("GET", "/v1/rules"), api("GET", "/v1/suggestions")]); return { figure: figureIn(answer), rules, tips }; },
  help: () => api("GET", "/v1/help"),
  async calendar() {
    const { reminders, ...dates } = await near(), n = reminders.daysAhead;
    // The days shown under each date are the ones this person chose, not the usual ones.
    return { ...dates, reminders, now: new Date().toISOString(), deadlines: dates.deadlines.map((d: any) => ({ ...d, reminders: n === null ? [] : [{ days: n, at: `${addDays(d.date, -n)}T23:59:59.999Z` }] })) };
  },
  async history() { const r = await api("GET", "/v1/audit"); return { ...r, check: null }; },
  async account() { const [{ calls }, { people }] = await Promise.all([api("GET", "/v1/usage"), api("GET", "/v1/people")]); return { calls, people }; },
};
/** The dates and what the person chose about them. Each time they are read, what is near is told once, if that is on. */
async function near(): Promise<any> {
  const who = state.me!.userId, [dates, reminders] = await Promise.all([api("GET", "/v1/deadlines"), api<Reminders>("GET", "/v1/reminders")]);
  if (state.me?.userId === who && reminders.web) tellOnce(who, dates.today, dueIn(dates.deadlines, dates.today, reminders.daysAhead), (d) => ({ title: d.name[state.lang], body: `${formatDate(locale(), d.date, "full")}, ${views.daysLeft(d, dates.today)}`, lang: state.lang, dir: locale().dir }));
  return { ...dates, reminders };
}
/** A page left open for days still tells of them. A failure is quiet: the screen itself says when something is wrong. */
setInterval(() => { if (state.me) near().catch(() => {}); }, 3_600_000);
/** The entries that came from this page, and its text when it is a CSV. */
async function besides(page: Page) {
  const shown = picture(page, state.sheet);
  const ids = (page.reading?.lines ?? []).map((l: any) => l.entryId).filter(Boolean) as string[];
  const [entries, csv] = await Promise.all([
    Promise.all(ids.map((id) => api("GET", `/v1/entries/${id}`))),
    page.mediaType === "text/csv" && !page.deleted ? fetch(`/v1/documents/${page.documentId}/page`).then((r) => (r.ok ? r.text() : "")).catch(() => "") : "",
  ]);
  await shown;
  return { csv, locked: new Map(entries.map((e: any) => [e.entryId, entryIn(e)])) };
}

const app = document.getElementById("app")!;
// Android asks for slightly taller buttons than iPhone. The styles hold both sizes.
if (/Android/.test(navigator.userAgent)) document.documentElement.dataset.system = "android";
const say = (text: string) => { document.getElementById("say")!.textContent = text; };
function render(): void {
  const active = document.activeElement?.id, caret = document.activeElement instanceof HTMLInputElement && document.activeElement.type === "text" ? document.activeElement.selectionStart : null;
  document.documentElement.lang = state.lang; document.documentElement.dir = locale().dir;
  document.title = state.me ? `${t(`nav.${state.view}`)}, ${t("app.name")}` : t("app.name");
  const inside = state.me && !state.recoveryCode;
  app.className = inside ? "app" : "door";
  app.innerHTML = inside ? shell(state.problem ? problemView(state.problem) : state.loading ? heading() + loadingView() : SCREENS[state.view]()) : doorView();
  // What was typed is put back by script and never written into the markup, because some of it is a password.
  for (const el of app.querySelectorAll<HTMLInputElement>("[data-form]")) if (state.form[el.dataset.form!] !== undefined) el.value = state.form[el.dataset.form!]!;
  if (active) { const el = document.getElementById(active) as HTMLInputElement | null; el?.focus({ preventScroll: true }); if (caret !== null) try { el?.setSelectionRange(caret, caret); } catch { /* not a text field */ } }
}

let visit = 0;
/** Loads the screen that is open. An answer that arrives after the person moved on is dropped. */
async function load(quiet = false): Promise<void> {
  const mine = ++visit;
  if (!quiet) { state.loading = true; state.problem = null; render(); }
  try {
    const got = await LOADERS[state.view]();
    if (mine !== visit) return;
    state.data = got; state.loading = false; state.problem = null;
  } catch (e) {
    if (mine !== visit) return;
    if (await signedOut(e)) return;
    if (!(e instanceof ApiError)) console.error(e);
    state.loading = false; state.problem = e instanceof ApiError ? e : new ApiError("INTERNAL");
  }
  render();
  if (!quiet) document.getElementById("main")?.classList.add("enter");
}
async function signedOut(e: unknown): Promise<boolean> {
  if (e instanceof ApiError && e.code === "OTHER_PERSON") { await changePerson(e); return true; }
  if (!(e instanceof ApiError) || e.code !== "SIGN_IN") return false;
  forgetPerson(); state.formError = e; location.hash = "sign-in"; route();
  return true;
}
/** Another window signed someone else in. Everything of the person before goes, and the new one is told whose ledger this is. */
async function changePerson(why: ApiError): Promise<void> {
  forgetPerson(); history.replaceState(null, "", "#overview"); state.view = "overview"; state.loading = false; state.problem = why;
  try { state.me = await api<Me>("GET", "/v1/me"); speakFor(state.me.userId); render(); } catch (e) { state.problem = null; if (!(await signedOut(e))) { state.formError = e as ApiError; location.hash = "sign-in"; route(); } }
}
function forgetPerson(): void { speakFor(null); dropPictures(); state.lastSource = ""; state.fix = null; state.removing = null; state.asking = null; state.problem = null; state.me = null; state.data = null; state.work.clear(); state.at.clear(); state.hand = null; state.form = {}; state.docId = null; state.recoveryCode = null; state.formError = null; state.note = null; state.invitation = null; state.address = null; }
/** A code is shown first, before anything else is asked of the server, because it cannot be shown twice. */
function keepCode(code: string): void { state.form = {}; state.formError = null; state.recoveryCode = code; state.copied = false; render(); }
async function enter(): Promise<void> {
  speakFor(null); state.me = await api<Me>("GET", "/v1/me"); speakFor(state.me.userId); state.form = {}; state.formError = null;
  if (DOORS.includes(location.hash.slice(1) as Door) || !location.hash) location.hash = "overview"; else route();
}

/** Shows what locking would do, or asks for what is still missing. Nothing is stored yet. */
async function check(w: Work): Promise<void> {
  const r = w.rate;
  if (r && (r.error = !r.rate.trim() ? "BAD_RATE" : !r.source.trim() ? "RATE_SOURCE" : !isIsoDate(r.asOf.trim()) ? "BAD_RATE_DATE" : r.reason !== null && !r.reason.trim() ? "RATE_REASON" : null)) return;
  const asked = JSON.stringify([w.draft, r]), shown = { draft: { ...w.draft }, rate: r ? { ...r } : null }, changed = () => JSON.stringify([w.draft, w.rate]) !== asked;
  if (w.fixes && !Object.keys(correctionOf(w, w.draft, r)).length && (r || !w.rateWas)) { w.error = "NOTHING_CHANGED"; return; }
  try {
    const p = await api("POST", "/v1/preview", { ...shown.draft, ...(shown.rate ? { rate: rateOut(shown.rate) } : {}) });
    if (changed()) return; // typed on while waiting: the answer is about something else, so the fields stay open
    w.shown = shown;
    w.checked = { date: w.draft.date!, description: w.draft.description, direction: w.draft.direction!, amount: parseDecimal(p.amount.amount, p.amount.currency) };
    w.landing = { fx: p.amount.currency === home() ? { ...fxIn(home(), home(), { rate: "1", source: "IDENTITY" }) } : fxIn(p.amount.currency, home(), { rate: p.rate, source: w.rate!.source, asOf: w.rate!.asOf }), home: parseDecimal(p.home.amount, home()), effect: p.figure && !w.fixes ? changeIn(p.change) : null };
    // The next rate typed by hand does not come from the source of an offer.
    if (w.rate && w.rate.source !== w.offer?.name) state.lastSource = w.rate.source;
    w.rateUsed = w.rate; w.rate = null; w.error = null;
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    if (changed()) { await signedOut(e); return; }
    if (e.code === "RATE_NEEDED") {
      const f = w.draft as { [K in keyof ProposedFields]: NonNullable<ProposedFields[K]> };
      w.checked = { date: f.date, description: f.description, direction: f.direction, amount: parseDecimal(f.amount, f.currency as never) }; w.landing = null; w.error = null;
      const was = w.rateWas, stays = was && was.base === f.currency && w.proposed.date === f.date;
      w.rate = (w.rateUsed?.base === f.currency ? w.rateUsed : null) ?? (stays ? { ...was } : { base: f.currency as never, quote: home(), rate: "", source: state.lastSource || (was?.source ?? ""), asOf: f.date, reason: null, error: null });
      // Without an answer the person types the rate, as always.
      w.offer = await api<{ offer: Offer | null }>("GET", `/v1/rates?from=${f.currency}&to=${home()}&day=${f.date}`).then((r) => r.offer, () => null);
      return;
    }
    if (w.rate) { w.rate.error = e.code; if (e.code === "RATE_REASON") w.rate.reason ??= ""; }
    w.error = e.code;
    if (await signedOut(e)) return;
  }
}
const rateOut = (r: RateDraft) => ({ rate: r.rate.trim(), source: r.source.trim(), asOf: r.asOf.trim(), ...(r.reason ? { reason: r.reason.trim() } : {}) });
/** Only what is different goes to the server. The rate goes along when it, the day or the currency is another one. */
function correctionOf(w: Work, draft: ProposedFields, rate: RateDraft | null | undefined): object {
  const changed = Object.fromEntries(Object.entries(draft).filter(([k, v]) => v !== w.proposed[k as keyof ProposedFields]));
  const kept = rate && w.rateWas && !("date" in changed) && !("currency" in changed) && JSON.stringify(rateOut(rate)) === JSON.stringify(rateOut(w.rateWas));
  return { ...changed, ...(rate && !kept ? { rate: rateOut(rate) } : {}) };
}
/** What the person said when the server asked whether two payments are one. */
interface Answer { sameAs?: string; notSameAs?: string[] }
/** The id of the entry that holds the payment now, or null when it is not in the ledger. */
async function lock(w: Work, answer: Answer): Promise<{ entryId: string | null } | null> {
  const { draft, rate } = w.shown!, sent = { ...(w.fixes ? correctionOf(w, draft, rate) : { ...draft, ...(rate ? { rate: rateOut(rate) } : {}) }), ...(w.entryKey ? { key: w.entryKey } : {}), ...answer }, now = JSON.stringify(sent);
  let entryId: string | null = null;
  if (answer.notSameAs) w.said = answer.notSameAs;
  try {
    ({ entryId } = await api("POST", w.url, sent));
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    if (e.code === "SAME_PAYMENT" && e.body?.entries?.length) { w.same = e.body.entries.map(sameIn); w.error = null; return null; }
    w.same = null;
    if (e.code === "OFFLINE") w.unanswered ??= now;
    // The first try got through and its answer was lost. What it said is in the ledger, and nothing else may be shown as saved.
    const arrived = e.code === "ALREADY_DONE" && w.unanswered !== undefined;
    if (!arrived || w.unanswered !== now) { w.error = arrived ? "FIRST_SAVED" : e.code; await signedOut(e); return null; }
  }
  if (draft.currency && !state.me!.currencies.includes(draft.currency)) state.me!.currencies.push(draft.currency);
  w.same = null; w.repeats = Boolean(answer.sameAs); w.locked = true; w.error = null; if (w.landing) w.landing = { ...w.landing, effect: null };
  say(t(answer.sameAs ? "line.repeat" : w.fixes ? "ledger.correction" : "act.locked"));
  return { entryId };
}
/** Loads the ledger again with this entry open, and puts the keyboard on it. */
async function showEntry(id: string | null): Promise<false> {
  state.fix = null; state.removing = null;
  if (id) { for (const e of state.data.entries as EntryModel[]) state.open.delete(e.entryId); state.open.add(id); } // one entry is open at a time
  await load(true); document.getElementById(id ? `e-${id}` : "hand-open")?.focus();
  return false;
}
async function settle(v: string, answer: Answer = {}): Promise<void | false> {
  const w = lineAt(v), done = await lock(w, answer);
  if (w === state.fix) return done ? showEntry(done.entryId) : undefined;
  if (w === state.hand) { if (!done) return; state.hand = null; return showEntry(answer.sameAs ?? null); }
  state.at.set(state.docId!, Number(v));
  const reading = state.data?.page?.reading;
  if (done && reading?.lines.every((_: unknown, i: number) => state.work.get(`${reading.extractionId}-${i}`)?.locked)) {
    // The last line of the page: show what the whole page changed. Without an answer the page still says it is saved.
    state.at.delete(state.docId!);
    await api("GET", "/v1/set-aside").then((s) => { state.data.total = figureIn(s).total; }).catch(() => { state.data.total = null; });
  }
}
async function upload(file: File): Promise<void> {
  state.uploadError = null; state.busy = "docs.uploading"; state.listOpen = false; render();
  try {
    let id: string;
    try { id = (await api("POST", "/v1/documents", file, { "x-file-name": encodeURIComponent(file.name) })).documentId; }
    catch (e) { if (e instanceof ApiError && e.code === "DUPLICATE") id = e.body.documentId; else throw e; }
    state.busy = "docs.reading"; render();
    await api("POST", `/v1/documents/${id}/extract`).catch((e) => { if (e.code !== "PAGE_SETTLED") throw e; });
    state.busy = null;
    openPage(id);
  } catch (e) {
    state.busy = null;
    if (await signedOut(e)) return;
    state.uploadError = errorText(e instanceof ApiError ? e : new ApiError("INTERNAL")); state.listOpen = true;
    await load(true);
  }
}
function openPage(id: string): void { state.sheet = 1; state.listOpen = false; const to = `documents/${id}`; if (location.hash.slice(1) === to) void load(true); else location.hash = to; }

/** How the tax of this year is counted. The server keeps it and answers with the new figure. */
async function choose(how: { scheme?: string; percent?: string }): Promise<void> {
  state.choiceError = null;
  try { state.data.figure = figureIn(await api("POST", "/v1/tax-choice", { taxYear: state.data.figure.answer.taxYear, ...how })); delete state.form.percent; window.scrollTo(0, 0); }
  catch (e) { if (!(e instanceof ApiError) || e.code !== "BAD_PERCENT" && e.code !== "UNKNOWN_SCHEME" && e.code !== "BAD_REQUEST") throw e; state.choiceError = e.code === "BAD_REQUEST" ? "BAD_PERCENT" : e.code; }
}
const lineAt = (v: string): Work => (v === "-1" ? state.hand! : v === "-2" ? state.fix! : state.work.get(`${state.data.page.reading.extractionId}-${v}`)!);
const ACTIONS: Record<string, (value: string) => void | boolean | Promise<void | boolean>> = {
  lang(v) { state.lang = v as Lang; localStorage.setItem("lang", v); },
  retry: () => { void (state.me ? load() : start()); return false; },
  async copy() { await navigator.clipboard?.writeText(state.recoveryCode!).then(() => { state.copied = true; say(t("code.copied")); }).catch(() => getSelection()?.selectAllChildren(document.getElementById("recovery-code")!)); },
  async saved() { state.recoveryCode = null; if (state.me) route(); else await start(); return false; },
  /** The page is read on its own screen, so that is where a person waits for it. */
  pick() { if (state.view !== "documents") location.hash = "documents"; picker.click(); },
  line(v) { state.at.set(state.docId!, Number(v)); },
  "edit-line"(v) { state.at.set(state.docId!, Number(v)); lineAt(v).editing = true; },
  list() { state.listOpen = true; },
  doc(v) { openPage(v); return false; },
  "open-doc"(v) { state.at.delete(v); openPage(v); return false; },
  "open-entry"(v) { state.open.add(v); location.hash = "ledger"; return false; },
  async sheet(v) { state.sheet += Number(v); await picture(state.data.page, state.sheet); },
  async read() {
    state.busy = "docs.reading"; render();
    try { await api("POST", `/v1/documents/${state.docId}/extract`); } catch (e) { if (!(await signedOut(e))) state.uploadError = errorText(e as ApiError); }
    state.busy = null; await load(true); return false;
  },
  async "older-docs"() { const r = await api("GET", `/v1/documents?before=${state.data.next}`); state.data.list.push(...r.documents); state.data.next = r.next; },
  async "older-entries"() { const r = await api("GET", `/v1/entries?before=${state.data.next}`); state.data.entries.push(...r.entries.map((e: any) => entryIn(e))); state.data.next = r.next; },
  async "older-events"() { const r = await api("GET", `/v1/audit?before=${state.data.next}`); state.data.events.push(...r.events); state.data.next = r.next; },
  async verify() { state.data.check = await api("GET", "/v1/audit/check"); },
  async confirm(v) { const w = lineAt(v); state.at.set(state.docId!, Number(v)); await check(w); if (w.checked) w.editing = false; },
  "confirm-hand": () => check(state.hand!),
  rate: (v) => check(lineAt(v)),
  /** Fills the fields. The person still looks at them and presses the button below. */
  offer(v) { const w = lineAt(v), o = w.offer!; w.rate = { ...w.rate!, rate: o.rate, source: o.name, asOf: o.day, error: null }; w.error = null; },
  unconfirm(v) { const w = lineAt(v); w.checked = null; w.landing = null; w.rate = null; w.error = null; w.same = null; w.editing = true; },
  lock: (v) => settle(v),
  /** The person says that it is another payment. What they were shown goes with the answer. */
  another(v) { return settle(v, { notSameAs: [...(lineAt(v).said ?? []), ...lineAt(v).same!.map((e) => e.entryId)] }); },
  async same(v) {
    const [line, n] = v.split(":") as [string, string], w = lineAt(line), { entryId } = w.same![Number(n)]!;
    if (!w.fixes) return settle(line, { sameAs: entryId });
    try { await api("POST", `/v1/entries/${w.entryId}/void`, { reason: t("same.reason") }); } catch (e) { if (await signedOut(e)) return false; if (!(e instanceof ApiError)) throw e; w.same = null; w.error = e.code; return; }
    say(t("ledger.removed")); return showEntry(entryId);
  },
  "hand-open"() { state.hand ??= blankWork(); if (state.view !== "ledger") { location.hash = "ledger"; return false; } },
  "hand-close"() { state.hand = null; },
  fix(v) { state.fix = fixWork(entryAt(v)); state.removing = null; },
  "fix-close"() { state.fix = null; },
  remove(v) { state.removing = v; state.fix = null; state.correctError = null; },
  "remove-stop"() { state.removing = null; },
  async "remove-go"(v) {
    const reason = (document.getElementById(`why-${v}`) as HTMLInputElement).value.trim();
    if (!reason) { state.correctError = "REASON_NEEDED"; return; }
    try { await api("POST", `/v1/entries/${v}/void`, { reason }); } catch (e) { if (await signedOut(e)) return false; if (!(e instanceof ApiError)) throw e; state.correctError = e.code; return; }
    say(t("ledger.removed")); return showEntry(v);
  },
  async check(v) { await api("POST", `/v1/entries/${v}/checks`, { state: "checked" }); say(t("ledger.checked")); await load(true); return false; },
  ask(v) { state.asking = v; state.correctError = null; },
  "ask-stop"() { state.asking = null; },
  async "ask-send"(v) {
    try { await api("POST", `/v1/entries/${v}/checks`, { state: "question", note: (document.getElementById(`ask-${v}`) as HTMLInputElement).value }); state.asking = null; await load(true); return false; }
    catch (e) { if (await signedOut(e)) return false; state.correctError = e instanceof ApiError ? e.code : "INTERNAL"; }
  },
  scheme: (v) => choose({ scheme: v }),
  own: () => choose({ percent: toLatinDigits((document.getElementById("percent") as HTMLInputElement).value) }),
  "own-off": () => choose({}),
  async away(v) { await api("POST", `/v1/suggestions/${v}/away`); for (const s of state.data.tips) if (s.id === v) s.away = true; say(t("tip.gone")); },
  async "help-accept"() { const { id, accountant } = state.data.request; state.invitation = await api("POST", `/v1/help/${id}/accept`, { accountantId: accountant.id }); await load(true); document.getElementById("invitation-code")?.focus(); return false; },
  async "help-decline"() { const { id, accountant } = state.data.request; await api("POST", `/v1/help/${id}/decline`, { accountantId: accountant.id }); await load(true); document.getElementById("help-state")?.focus(); return false; },
  async "help-close"() { await api("POST", `/v1/help/${state.data.request.id}/close`); state.invitation = null; await load(true); document.getElementById("question")?.focus(); return false; },
  async "days-save"() {
    const v = (document.getElementById("days-ahead") as HTMLSelectElement).value;
    await api("PUT", "/v1/reminders", { daysAhead: v ? Number(v) : null, web: v !== "" && state.data.reminders.web }); say(t("rem.saved")); await load(true); return false;
  },
  /** The browser asks the person now, because they pressed, and at no other time. */
  async "web-on"() {
    if (await Notification.requestPermission() !== "granted") return;
    await api("PUT", "/v1/reminders", { daysAhead: state.data.reminders.daysAhead, web: true }); await load(true); document.getElementById("web-off")?.focus(); return false;
  },
  async "web-off"() { await api("PUT", "/v1/reminders", { daysAhead: state.data.reminders.daysAhead, web: false }); await load(true); document.getElementById("web-on")?.focus(); return false; },
  async "email-on"() { await api("PUT", "/v1/reminders", { daysAhead: state.data.reminders.daysAhead, web: state.data.reminders.web, email: true, language: state.lang }); await load(true); document.getElementById("email-off")?.focus(); return false; },
  async "email-off"() { await api("PUT", "/v1/reminders", { daysAhead: state.data.reminders.daysAhead, web: state.data.reminders.web, email: false }); await load(true); document.getElementById("email-on")?.focus(); return false; },
  async "link-make"() { const { path } = await api("POST", "/v1/calendar-link", { language: state.lang }); state.address = { url: new URL(path, location.origin).href, copied: false }; await load(true); document.getElementById("calendar-address")?.focus(); return false; },
  async "link-copy"() { await navigator.clipboard?.writeText(state.address!.url).then(() => { state.address!.copied = true; say(t("code.copied")); }).catch(() => getSelection()?.selectAllChildren(document.getElementById("calendar-address")!)); },
  async "link-end"() { await api("DELETE", "/v1/calendar-link"); state.address = null; say(t("rem.ended")); await load(true); document.getElementById("link-make")?.focus(); return false; },
  async invite() { state.invitation = await api("POST", "/v1/invitations"); },
  async "end-access"(v) { await api("POST", `/v1/people/${v}/remove`); await load(true); return false; },
  async "sign-out"() {
    try { await api("DELETE", "/v1/sessions"); } catch (e) { if (!(e instanceof ApiError) || !["SIGN_IN", "OTHER_PERSON"].includes(e.code)) throw new ApiError("STILL_IN"); if (e.code === "OTHER_PERSON") throw e; }
    forgetPerson(); location.hash = "sign-in"; route(); return false; },
};
/** Where the keyboard goes after a button is replaced by what it led to. */
const NEXT: Record<string, (v: string) => string[]> = {
  confirm: (v) => { const { key } = lineAt(v); return [`k-${key}`, `rate-${key}`]; }, "confirm-hand": () => ["k-hand", "rate-hand"], rate: (v) => { const { key } = lineAt(v); return [`k-${key}`, `reason-${key}`]; }, offer: (v) => [`rt-${lineAt(v).key}`],
  unconfirm: (v) => [`amount-${lineAt(v).key}`], "edit-line": (v) => [`amount-${lineAt(v).key}`], line: (v) => [`ok-${lineAt(v).key}`], lock: (v) => [`sq-${lineAt(v).key}`, "ln-on", "done"], another: (v) => [`sq-${lineAt(v).key}`, "ln-on", "done"], same: (v) => [`sq-${lineAt(v.split(":")[0]!).key}`, "ln-on", "done"], fix: () => ["amount-fix"], "fix-close": (v) => [`fx-${v}`], remove: (v) => [`why-${v}`], "remove-go": (v) => [`why-${v}`], "remove-stop": (v) => [`rm-${v}`], ask: (v) => [`ask-${v}`], "hand-open": () => ["date-hand"], "hand-close": () => ["hand-open"], away: () => ["tips"],
};

app.addEventListener("click", async (event) => {
  const b = (event.target as Element).closest<HTMLElement>("[data-act]");
  if (!b || (b as HTMLButtonElement).disabled) return;
  const act = b.dataset.act!, v = b.dataset.v ?? "";
  if (b instanceof HTMLAnchorElement) event.preventDefault();
  const working = b instanceof HTMLButtonElement && !["lang", "sheet", "line"].includes(act);
  if (working) (b as HTMLButtonElement).disabled = true; // one press, one request
  try { if ((await ACTIONS[act]!(v)) === false) return; } catch (e) {
    if (await signedOut(e)) return;
    say(errorText(e instanceof ApiError ? e : new ApiError("INTERNAL")));
    state.problem = e instanceof ApiError ? e : new ApiError("INTERNAL"); if (!(e instanceof ApiError)) console.error(e);
  }
  render();
  for (const id of state.problem ? [] : NEXT[act]?.(v) ?? []) { const el = document.getElementById(id); if (el) { el.focus({ preventScroll: true }); break; } }
});
app.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target as HTMLFormElement, send = form.dataset.send!, f = state.form;
  if (state.busy) return;
  state.formError = null; state.note = null; state.busy = "state.loading"; if (state.data) state.data.asked = send;
  form.querySelector("button")!.disabled = true;
  try {
    if (send === "sign-in") { await api("POST", "/v1/sessions", { email: f.email, password: f.password }); await enter(); }
    else if (send === "sign-up") { const r = await api("POST", "/v1/accounts", { email: f.email, password: f.password, name: f.name, country: f.country }); keepCode(r.recoveryCode); }
    else if (send === "join") { const r = await api("POST", "/v1/invitations/accept", { code: f.code, email: f.email, password: f.password, name: f.name }); keepCode(r.recoveryCode); }
    else if (send === "recover") { const r = await api("POST", "/v1/recovery", { email: f.email, code: f.code, password: f.password }); keepCode(r.recoveryCode); }
    else if (send === "password") { await api("POST", "/v1/me/password", { current: f.current, password: f.fresh }); state.form = {}; state.note = "acct.changed"; }
    else if (send === "new-code") { const r = await api("POST", "/v1/me/recovery-code", { password: f.again }); keepCode(r.recoveryCode); }
    else if (send === "help") { state.data = await api("POST", "/v1/help", { question: f.question, language: state.lang }); state.form = {}; }
    else if (send === "close") { await api("POST", "/v1/me/close", { password: f.leaving }); forgetPerson(); location.hash = "sign-in"; }
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    if (e.code !== "OTHER_PERSON" || !(await signedOut(e))) state.formError = e;
  } finally { state.busy = null; }
  render();
  if (send === "help") document.getElementById("help-state")?.focus();
});
app.addEventListener("input", (event) => {
  const el = event.target as HTMLInputElement;
  if (el.dataset.form) { state.form[el.dataset.form] = el.value; return; }
  if (el.dataset.rate) { const r = lineAt(el.dataset.v!).rate!, k = el.dataset.rate as "rate"; r[k] = k === ("source" as string) || k === ("reason" as string) ? el.value : toLatinDigits(el.value); return; }
  const field = el.dataset.field as "date" | undefined;
  if (!field) return;
  const w = lineAt(el.dataset.v!), words = field === ("description" as string), value = words ? el.value : toLatinDigits(el.value);
  w.draft = { ...w.draft, [field]: value === "" && !words ? null : value };
  el.closest(".f")!.classList.toggle("mine", w === state.hand || (w.draft[field] !== w.proposed[field] && value !== ""));
  if (field !== "date" || isIsoDate(value)) el.closest(".f")!.classList.toggle("need", value === "" && !words && w !== state.hand);
});
/** Outside the part that is drawn again, so a choice made while the screen refreshes is not lost. */
const picker = Object.assign(document.createElement("input"), { type: "file", id: "file", hidden: true, accept: ".pdf,.png,.jpg,.jpeg,.csv,application/pdf,image/png,image/jpeg,text/csv" });
document.body.append(picker);
picker.addEventListener("change", () => { const file = picker.files?.[0]; picker.value = ""; if (file) void upload(file); });
for (const type of ["dragover", "dragleave", "drop"] as const) document.addEventListener(type, (event) => {
  event.preventDefault(); // a file dropped beside the box must not replace the page
  const box = (event.target as Element).closest?.("[data-drop]");
  document.querySelector("[data-drop]")?.classList.toggle("over", type === "dragover" && box !== null);
  const file = type === "drop" && box ? event.dataTransfer?.files[0] : null;
  if (file) void upload(file);
});
app.addEventListener("toggle", (event) => {
  const d = event.target as HTMLDetailsElement;
  if (!d.dataset?.fold) return;
  if (d.open) state.open.add(d.dataset.fold); else state.open.delete(d.dataset.fold);
}, true);

function route(): void {
  const [name, id] = location.hash.slice(1).split("/") as [string, string | undefined];
  if (!state.me) {
    state.door = DOORS.includes(name as Door) ? name as Door : "sign-in";
    if (state.door !== name) state.formError ??= null; else if (state.formError?.code !== "SIGN_IN") state.formError = null;
    if (state.door === "sign-up") void askCountries();
    return render();
  }
  if (state.recoveryCode) return render();
  state.view = [...VIEWS, ...MORE].includes(name as View) ? name as View : "overview";
  state.docId = state.view === "documents" && /^[0-9a-f-]{36}$/.test(id ?? "") ? id! : null;
  state.fix = null; state.removing = null; state.asking = null; state.invitation = null; state.address = null; state.note = null; state.formError = null; state.uploadError = null; state.form = {}; state.choiceError = null;
  void load(); window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
/** Back online: the screen that could not load tries by itself. */
window.addEventListener("online", () => { if (state.problem?.code === "OFFLINE") void load(); });

async function start(): Promise<void> {
  try { await enter(); } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    if (e.code !== "SIGN_IN") state.formError = e;
    route();
  }
}
void start();
