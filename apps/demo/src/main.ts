import demo from "virtual:demo";
import { ExtractionGateway, MockProvider, microUsdToText } from "@ledger/ai";
import { type CountryCode, type LockedEntry, isIsoDate, lockEntry } from "@ledger/domain";
import { deadlinesOut, percentIn } from "@ledger/domain/rules/browser";
import { inspect } from "@ledger/files";
import { DEFAULT_LANG, type Lang, type MessageKey, localeFor } from "@ledger/i18n";
import { type EntryModel, type LineModel, createViews, esc, figureIn, lineToShow, toLatinDigits } from "@ledger/ui";
import { GATES } from "../../../evals/gates.ts";
import { type CaseScore, scoreCase, total } from "../../../evals/score.ts";
import { DEMO_NOW, DEMO_TODAY, DOCUMENTS, type DemoDocument } from "./data.ts";
import { REGIONS } from "./rules.ts";
import { type Line, MODEL, type Reading, Workspace, refusal } from "./store.ts";

/** Three places in the bar. A statement and what the figure is made of open from Home, and the checks from the corner. */
const BAR = ["overview", "ledger", "calendar"] as const, CORNER = "evals" as const, VIEWS = [...BAR, "documents", "setaside"] as const;
type View = (typeof VIEWS)[number] | typeof CORNER;
const COUNTRIES: readonly CountryCode[] = ["EG", "GB", "US"];
const NAV_ICON: Record<(typeof BAR)[number] | typeof CORNER, string> = { overview: "house", ledger: "book-open", calendar: "calendar", evals: "list-checks" };
const byId = new Map(demo.documents.map((d) => [d.id, d]));
const spaces = Object.fromEntries(COUNTRIES.map((c) => [c, new Workspace(c)])) as Record<CountryCode, Workspace>;

interface EvalRun { dev: CaseScore[]; holdout: CaseScore[]; gates: boolean[]; ms: number }
const state = {
  country: "GB" as CountryCode, lang: "en" as Lang, view: "home" as View | "home",
  doc: { EG: DOCUMENTS.EG[0]!.id, GB: DOCUMENTS.GB[0]!.id, US: DOCUMENTS.US[0]!.id } as Record<CountryCode, string>,
  /** The line on the screen, for each document, and the ones whose fields a person opened. */
  at: new Map<string, number>(), editing: new Set<Line>(),
  listOpen: false, editingText: null as string | null, refused: null as string | null,
  open: new Set<string>(["trace-raw"]), correcting: null as string | null, correctError: null as string | null, choiceError: null as string | null,
  run: null as EvalRun | null, running: false,
  trial: null as { lang: Lang; space: Workspace; doc: string; line: Line } | null,
  sampleOpen: false,
};
const ws = () => spaces[state.country];
const locale = () => localeFor(state.lang, state.country);
const views = createViews({ lang: () => state.lang, locale, icons: demo.icons, open: state.open, currencies: () => [ws().rules.currency, ...ws().ledger.effective.map((e) => e.amount.currency)] });
const { langPick, notice, drawer, top, side, back, readingView, traceSteps, arithmetic, setAsideView, ledgerList, correction, calendarView, overviewView } = views;
const { t, icon, amount, copied, day, data, note, ltr, list, fold, code } = views.kit;

function shell(content: string): string {
  const place = (v: keyof typeof NAV_ICON) => ({ view: v, label: `nav.${v}` as const, icon: NAV_ICON[v] });
  const country = `<span class="country"><label class="sr" for="country">${esc(t("country.pick"))}</label><select id="country">${COUNTRIES.map((c) => `<option value="${c}" ${c === state.country ? "selected" : ""}>${esc(t(`country.${c}`))}</option>`).join("")}</select></span>`;
  return `
${top("home", t("app.name"), side(place(CORNER), state.view) + country)}
${views.nav(BAR.map(place), state.view === "documents" || state.view === "setaside" ? "overview" : state.view)}
<main id="main" class="${state.view}">
  ${content}
  ${notice()}
  <p class="where">${t("workspace.clock", { date: day(DEMO_TODAY) })}</p>
</main>`;
}

/** The shared screens draw plain models. These turn a line and an entry of the demo into them. */
function lineModel(docId: string, l: Line, index: number): LineModel {
  const seen = l.confirmed ? l.entry ? { entry: l.entry, effect: null } : ws().preview(l) : null;
  return { key: `${docId}-${index}`, index, proposed: l.proposed, draft: l.draft, error: l.error, checked: l.confirmed, editing: state.editing.has(l), landing: seen && { fx: seen.entry.fx, home: seen.entry.home, effect: seen.effect }, locked: l.entry !== null };
}
const entryModel = (w: Workspace) => {
  const replaced = new Set(w.ledger.history.map((e) => e.correctsEntryId));
  return (e: LockedEntry): EntryModel => ({ ...e, replaced: replaced.has(e.entryId), readBy: w.readBy.get(e.entryId) ?? null });
};
const reading = (docId: string, r: Reading) => ({ text: r.text, flags: r.result.flags, trace: r.result.trace, at: state.at.get(docId) ?? null, total: ws().figure().worked?.total ?? null, lines: r.lines.map((l, i) => lineModel(docId, l, i)) });

function documentsView(): string {
  const id = state.doc[state.country];
  const list = DOCUMENTS[state.country].map((m) => {
    const d = byId.get(m.id)!;
    return `<li><button id="d-${m.id}" class="file" data-act="doc" data-v="${m.id}" ${m.id === id ? 'aria-current="true"' : ""}>
      ${icon(d.kind === "csv" ? "sheet" : d.kind === "pdf" ? "file-text" : "image")}
      <span><strong>${esc(m.about[state.lang])}</strong><small>${esc(t(`kind.${d.kind}`))}</small></span>
      </button></li>`;
  }).join("");
  return `
  <div class="docs ${state.listOpen ? "listing" : ""}">
    ${state.listOpen ? back("overview", "nav.overview") : ""}
    <h1 class="${state.listOpen ? "" : "sr"}">${esc(t("docs.title"))}</h1>
    <ul class="files tile">${list}</ul>
    <section class="desk">
      <button id="back" class="back" data-act="list">${icon("arrow-left", "flip")}${esc(t("docs.back"))}</button>
      ${desk(byId.get(id)!)}
    </section>
  </div>`;
}

function paper(d: DemoDocument): string {
  const r = ws().readings.get(d.id), here = r?.lines.length ? r.result.extraction?.lines[lineToShow(r.lines.map((l) => ({ locked: l.entry !== null })), state.at.get(d.id))]?.sourceLine : undefined;
  const about = DOCUMENTS[state.country].find((m) => m.id === d.id)!.about[state.lang];
  return `<figure class="paper" tabindex="0">
    ${d.image ? `<img src="${d.image}" alt="${esc(about)}">` : `<pre dir="auto">${d.text.replace("\uFEFF", "").split(/\r?\n/).map((l, i) => (i === here ? `<mark>${esc(l)}</mark>` : esc(l))).join("\n")}</pre>`}
    <figcaption>${ltr(d.file)}</figcaption></figure>`;
}

function desk(d: DemoDocument): string {
  const r = ws().readings.get(d.id);
  return `
  <div class="pair ${d.image ? "" : "typed"}">
    <div class="fields">
      ${r ? readingView(reading(d.id, r)) : `<div class="head"><h2>${esc(t("docs.toread"))}</h2><p>${esc(t("reading.why"))}</p></div><div class="acts"><button id="read" class="main" data-act="read">${esc(t("docs.read"))}</button></div>`}
    </div>
    ${paper(d)}
  </div>
  ${r ? traceView(d, r) : ""}
  ${r ? breakView() : ""}`;
}

function traceView(d: DemoDocument, r: Reading): string {
  const edit = ws().isSettled(d.id) ? `<p class="soft">${esc(t("docs.settled"))}</p>` : state.editingText === null
    ? `<button id="edit-text" class="quiet" data-act="edit-text">${esc(t("act.edit"))}</button>`
    : `<label for="raw">${esc(t("trace.edit"))}</label><textarea id="raw" dir="auto" rows="9" spellcheck="false">${esc(state.editingText)}</textarea><div class="acts"><button id="again" class="main" data-act="again">${esc(t("trace.again"))}</button><button id="restore" class="quiet" data-act="restore">${esc(t("trace.reset"))}</button></div>`;
  const out = traceSteps(reading(d.id, r), edit, `<p>${esc(t("evals.spent"))}: ${ltr(microUsdToText(ws().spent))}</p>`);
  const done = r.lines.filter((l) => l.confirmed).length, locked = r.lines.filter((l) => l.entry);
  out.push(fold("trace-human", r.lines.length && done === r.lines.length ? "ok" : "todo", t("trace.human"), esc(r.lines.length ? t("trace.human.sum", { done, all: r.lines.length }) : t("trace.human.none")), `<p>${esc(t("trace.human.body"))}</p>`));
  out.push(fold("trace-rules", locked.length ? "ok" : "todo", t("trace.rules"), esc(locked.length ? t("trace.rules.sum", { n: locked.length }) : t("trace.rules.wait")),
    `<p>${esc(t("trace.rules.body"))}</p>${locked.length ? code(locked.map((l) => arithmetic(l.entry!)).join("\n\n")) : ""}`));
  return `<section class="trace">${drawer("how", t("trace.title"), `<p class="soft">${esc(t("trace.mocknote"))}</p><ol class="steps">${out.join("")}</ol><a class="aside-link" href="#evals">${esc(t("home.results"))}</a>`, t("trace.mock"))}</section>`;
}

function breakView(): string {
  return `<section class="break">${drawer("break", t("break.title"), `<div class="acts">${(["unconfirmed", "model", "duplicate", "program"] as const).map((k) => `<button id="b-${k}" class="plainbtn" data-act="break" data-v="${k}">${esc(t(`break.${k}`))}</button>`).join("")}</div>
    ${state.refused ? `<p class="alert" id="refused">${icon("x")}<span>${esc(t(`err.${state.refused}` as MessageKey))} ${ltr(`(${state.refused})`)}</span></p>` : ""}`)}</section>`;
}

function ledgerView(): string {
  const w = ws(), model = entryModel(w);
  const rows = [...w.ledger.history].sort((a, b) => b.date.localeCompare(a.date) || b.entryId.localeCompare(a.entryId)).map(model);
  return `
  <div class="head"><h1>${esc(t("ledger.title"))}</h1><p>${esc(t("ledger.sub"))}</p></div>
  ${ledgerList(w.rules.currency, rows, (e) => correction(e, state.correcting === e.entryId, state.correctError))}`;
}
const aboutOf = (id: string) => DOCUMENTS[state.country].find((m) => m.id === id)!.about[state.lang];
const calendar = () => calendarView({ today: DEMO_TODAY, now: DEMO_NOW, taxYearStart: ws().rules.taxYearStart, deadlines: deadlinesOut(ws().rules, DEMO_TODAY) }, "");
const setAside = () => setAsideView({ figure: figureIn(ws().answer()), rules: ws().rules, choice: { error: state.choiceError } });
function overview(): string {
  const w = ws(), waiting = w.waiting(), model = entryModel(w);
  return overviewView({
    figure: figureIn(w.answer()), waitingCount: waiting.length, income: w.income(),
    waiting: waiting.map(({ docId, index, line }) => ({ docId, name: aboutOf(docId), index, fields: line.draft, checked: line.confirmed })),
    unreadable: [...w.readings.values()].filter((r) => !r.lines.length).length, unread: DOCUMENTS[state.country].filter((d) => !w.readings.has(d.id)).length,
    conversions: [...w.ledger.effective].filter((e) => e.fx.source !== "IDENTITY").sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4).map(model),
  }, `<a id="n-documents" class="main" href="#documents">${esc(t("home.sampleDoc"))}</a>`);
}

function evalsView(): string {
  const live = state.run, saved = demo.report.sets;
  const pick = (k: "dev" | "holdout") => (live ? { totals: total(live[k]), cases: live[k] } : saved[k]);
  const blind = pick("holdout"), dev = pick("dev");
  const gates = GATES.map((g, i) => ({ id: g.id, claim: g.claim, pass: live ? live.gates[i]! : demo.report.gates[i]!.pass }));
  const count = demo.dev.length + demo.holdout.length;
  type Row = (typeof blind.cases)[number];
  const docs = (cases: readonly Row[]) => `<ul class="results">${cases.map((c) => {
    const n = c.right + c.blank + c.wrong || 1, w = (x: number) => (100 * x) / n;
    return `<li><span class="name">${ltr(c.file)}</span><span class="${c.pass ? "good" : "bad"}">${icon(c.pass ? "check" : "x")}${esc(t(c.pass ? "evals.pass" : "evals.miss"))}</span>
      <span class="bar" role="img" aria-label="${c.right} ${esc(t("evals.right"))}, ${c.blank} ${esc(t("evals.blank"))}, ${c.wrong} ${esc(t("evals.wrong"))}"><i class="r" style="width:${w(c.right)}%"></i><i class="b" style="width:${w(c.blank)}%"></i><i class="w" style="width:${w(c.wrong)}%"></i></span>
      ${c.notes.length ? `<details data-fold="ev-${c.id}" ${state.open.has(`ev-${c.id}`) ? "open" : ""}><summary>${icon("chevron-right", "chev flip")}${c.notes.length}</summary>${list(c.notes)}</details>` : "<span></span>"}</li>`;
  }).join("")}</ul>`;
  const set = (title: MessageKey, s: typeof blind, big = false) => `<section class="set ${big ? "lead" : ""}"><p class="score"><b>${ltr(`${s.totals.passed}/${s.totals.documents}`)}</b>${esc(t(title))}</p>
    <p class="tally"><span class="r">${s.totals.right} ${esc(t("evals.right"))}</span><span class="b">${s.totals.blank} ${esc(t("evals.blank"))}</span><span class="w">${s.totals.wrong} ${esc(t("evals.wrong"))}</span></p>${big ? docs(s.cases) : drawer("dev-docs", t("home.each"), docs(s.cases))}</section>`;
  return `
  <div class="head"><h1>${esc(t("evals.title"))}</h1><p>${esc(t("evals.warn"))}</p></div>
  <div class="runbar"><button id="run" class="main" data-act="run" ${state.running ? "disabled" : ""}>${esc(t(state.running ? "evals.running" : "evals.run", { n: count }))}</button>
    <p>${live ? esc(t("evals.live", { ms: live.ms })) : t("evals.saved", { date: day(demo.report.ranAt) })}</p></div>
  <div class="sets">${set("evals.blind", blind, true)}
    <section class="set"><p class="score"><b>${ltr(`${gates.filter((g) => g.pass).length}/${gates.length}`)}</b>${esc(t("evals.gates"))}</p>
      <ul class="gates">${gates.map((g) => `<li>${icon(g.pass ? "check" : "x", g.pass ? "good" : "bad")}<span>${note(g.claim)}</span></li>`).join("")}</ul></section>
    ${set("evals.dev", dev)}</div>`;
}

/** The website. Its middle is not a picture of the product: it is the product, on one line. */
function siteView(): string {
  const blind = demo.report.sets.holdout.totals, gates = demo.report.gates;
  const go = (id: string, cls: string, act: string) => `<button id="${id}" class="${cls}" data-act="enter" data-v="${state.country}">${esc(t("home.open"))}</button>${act}`;
  return `
<header class="site-top"><a class="brand" id="brand" href="#home">${esc(t("app.name"))}</a>
  <nav aria-label="${esc(t("app.name"))}"><button id="j-dash" data-act="enter" data-v="${state.country}">${esc(t("home.dashboard"))}</button><button id="j-where" data-act="jump" data-v="where">${esc(t("home.countries"))}</button><button id="j-reads" data-act="jump" data-v="reads">${esc(t("home.tests"))}</button></nav>
  ${langPick()}</header>
<main id="main">
  <section class="hero"><h1>${esc(t("home.title"))}</h1>
    <p class="lede">${esc(t("home.sub"))}</p>
    <div class="acts">${go("enter-top", "main", `<a class="quiet" id="try" href="#documents">${esc(t("home.try"))}</a>`)}</div>
  </section>
  ${counterView()}
  ${notice()}
  <section class="where-list" id="where"><div class="intro"><h2>${esc(t("home.countries"))}</h2></div>
    <ul>${COUNTRIES.map((c) => {
      const { currency } = spaces[c].rules;
      return `<li><h3>${esc(t(`country.${c}`))}</h3><p>${t("home.books", { currency: ltr(currency) })}</p>
        <button id="go-${c}" class="quiet" data-act="enter" data-v="${c}">${esc(t("home.go", { country: t(`country.${c}`) }))}</button></li>`;
    }).join("")}</ul></section>
  <section class="reads" id="reads"><div class="intro"><h2>${esc(t("home.tests"))}</h2></div>
    <div><p class="tallies"><span><b>${ltr(`${blind.passed}/${blind.documents}`)}</b>${esc(t("home.blind"))}</span><span><b>${ltr(`${gates.filter((g) => g.pass).length}/${gates.length}`)}</b>${esc(t("home.rules"))}</span></p>
      <p class="soft">${esc(t("trace.mock"))}.</p><a class="aside-link" href="#evals">${esc(t("home.each"))}</a></div></section>
  <section class="notes">${drawer("refuses", t("home.refuses"), `<dl>${([1, 2, 3, 4] as const).map((n) => `<div><dt>${esc(t(`home.no${n}`))}</dt><dd>${esc(t(`home.no${n}.why`))}</dd></div>`).join("")}</dl>`)}
    ${drawer("missing", t("home.missing"), `<ul>${([1, 2, 3, 4, 5] as const).map((n) => `<li>${esc(t(`home.miss${n}`))}</li>`).join("")}</ul>`)}</section>
</main>
<footer><p>${esc(t("app.name"))}. ${esc(t("home.status"))}</p><p class="soft">${esc(t("home.foot"))}</p></footer>`;
}

function counterView(): string {
  const { space, doc, line } = state.trial!, d = byId.get(doc)!, r = space.readings.get(doc)!;
  const seen = line.confirmed ? line.entry ? { entry: line.entry, effect: null } : space.preview(line) : null;
  const row = (l: Line, live: boolean) => `<li class="${l.confirmed ? "ink" : "copy"} ${live ? "" : "rest"}"><span class="date"><bdi>${day(l.draft.date!)}</bdi></span><span>${data(l.draft.description)}</span><strong>${copied(l.draft.amount!, l.draft.currency!, l.draft.direction === "out")}</strong></li>`;
  return `<section class="counter ${state.sampleOpen ? "show-page" : ""}" id="how" aria-label="${esc(t("home.how"))}">
    <div class="pane carbon"><ol>${r.lines.map((l) => row(l, l === line)).join("")}</ol>
      ${line.confirmed ? `<p class="stamp">${icon("check")}${esc(t("trace.human.sum", { done: 1, all: r.lines.length }))}</p>` : `<button id="trial-confirm" class="main" data-act="trial-confirm">${esc(t("act.confirm"))}</button>`}
      <button id="view-page" class="quiet" data-act="sample-page" aria-expanded="${state.sampleOpen}">${esc(t(state.sampleOpen ? "home.hideSample" : "home.sample"))}</button>
      ${state.sampleOpen ? `<div class="pane sheet"><div class="paper receipt" tabindex="0"><img src="${d.image}" alt="${esc(Object.values(DOCUMENTS).flat().find((m) => m.id === doc)!.about[state.lang])}"></div></div>` : ""}
      ${seen ? `<div class="pane book"><div class="lands"><p class="lab">${esc(t(seen.effect ? "home.preview" : "line.home"))}</p><p class="landing receipt-total">${amount(seen.entry.home)}</p></div>
      ${seen.effect ? `<button id="trial-lock" class="main" data-act="trial-lock">${esc(t("act.lock"))}</button>`
        : `<div class="acts"><p class="stamp">${icon("lock")}${esc(t("act.locked"))}</p><button id="trial-again" class="quiet" data-act="trial-again">${esc(t("home.again"))}</button></div>`}</div>` : ""}
    </div>
  </section>`;
}

const app = document.getElementById("app")!;
// Android asks for slightly taller buttons than iPhone. The styles hold both sizes.
if (/Android/.test(navigator.userAgent)) document.documentElement.dataset.system = "android";
const say = (text: string) => { document.getElementById("say")!.textContent = text; };
let toastTimer = 0;
function toast(text: string): void {
  const el = document.getElementById("toast");
  if (!el) return;
  el.hidden = false;
  el.textContent = text;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => { el.hidden = true; }, 2800);
}
/** After a line is confirmed: how far the page is, and not the name of the button that was just pressed. */
function told(r: Reading): void {
  const text = t("trace.human.sum", { done: r.lines.filter((l) => l.confirmed).length, all: r.lines.length });
  say(text); toast(text);
}
function isolateFigures(): void {
  for (const el of app.querySelectorAll<HTMLElement>(".date, time, .rate")) {
    if (el.querySelector("bdi") || el.closest("bdi") || el.children.length) continue;
    const text = (el.textContent ?? "").trim();
    if (!text) continue;
    el.innerHTML = `<bdi${el.matches(".rate") || /^[\d\s./:+\-−x×=,A-Z]+$/.test(text) ? ' dir="ltr"' : ""}>${el.innerHTML}</bdi>`;
  }
}

function render(): void {
  const active = document.activeElement?.id;
  document.documentElement.lang = state.lang;
  document.documentElement.dir = locale().dir;
  const screens: Record<View, () => string> = { overview, documents: documentsView, setaside: setAside, ledger: ledgerView, calendar, evals: evalsView };
  app.className = state.view === "home" ? "site" : "app";
  app.innerHTML = state.view === "home" ? siteView() : shell(screens[state.view]());
  isolateFigures();
  if (active) document.getElementById(active)?.focus({ preventScroll: true });
  window.claude?.hot?.snapshot?.(() => ({ country: state.country, lang: state.lang }));
}

const currentDoc = () => byId.get(state.doc[state.country])!;
const currentReading = () => ws().readings.get(currentDoc().id)!;
async function read(d: DemoDocument, text = d.text): Promise<void> {
  state.refused = null;
  ws().accept(d.sha256);
  await ws().read(d.id, text);
}
function openView(v: View | "home"): void {
  state.view = v; state.refused = null; state.choiceError = null; state.correcting = null;
  render();
  document.getElementById("main")?.classList.add("enter");
  window.scrollTo(0, 0);
}

/** Where focus goes once the next view is drawn, so a keyboard does not fall back to the top of the page. */
let landing: string | null = null;
function follow(view: View, selector = "h1"): void { landing = selector; location.hash = view; }
function land(selector: string): void {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) return;
  if (el.tabIndex < 0) el.tabIndex = -1;
  el.focus({ preventScroll: selector === "h1" });
}
const ACTIONS: Record<string, (value: string) => void | Promise<void>> = {
  async country(v) {
    state.country = v as CountryCode; state.lang = DEFAULT_LANG[state.country]; state.editingText = null; state.refused = null; state.correcting = null; state.listOpen = false;
    await ensureFirst();
  },
  async lang(v) {
    state.lang = v as Lang;
    state.sampleOpen = false;
    // On the website the specimen and the way in follow the language. Inside, the country stays put.
    if (state.view === "home") { if (v === "ar") state.country = "EG"; else if (state.country === "EG") state.country = "GB"; await ensureFirst(); await ensureTrial(); }
  },
  async enter(v) { state.country = v as CountryCode; await ensureFirst(); follow("overview"); },
  "open-doc"(v) { state.doc[state.country] = v; state.listOpen = false; state.editingText = null; state.at.delete(v); follow("documents"); },
  "open-entry"(v) { state.open.add(v); follow("ledger", `[data-fold="${v}"] > summary`); },
  "trial-confirm"() { state.trial!.space.confirm(state.trial!.line); told(state.trial!.space.readings.get(state.trial!.doc)!); },
  "trial-lock"() { state.trial!.space.lock(state.trial!.line); say(t("act.locked")); toast(t("act.locked")); },
  async "trial-again"() { await ensureTrial(true); },
  "sample-page"() { state.sampleOpen = !state.sampleOpen; },
  list() { state.listOpen = true; },
  doc(v) { state.doc[state.country] = v; state.listOpen = false; state.editingText = null; state.refused = null; },
  async read() { await read(currentDoc()); say(t("docs.waiting")); },
  line(v) { state.at.set(currentDoc().id, Number(v)); },
  "edit-line"(v) { state.at.set(currentDoc().id, Number(v)); state.editing.add(currentReading().lines[Number(v)]!); },
  confirm(v) {
    const line = currentReading().lines[Number(v)]!;
    state.at.set(currentDoc().id, Number(v));
    ws().confirm(line);
    if (!line.error) state.editing.delete(line);
    if (line.error) say(t(`err.${line.error}` as MessageKey)); else told(currentReading());
  },
  unconfirm(v) { const line = currentReading().lines[Number(v)]!; line.confirmed = null; state.editing.add(line); },
  lock(v) { const lines = currentReading().lines; ws().lock(lines[Number(v)]!); if (lines.every((l) => l.entry)) state.at.delete(currentDoc().id); else state.at.set(currentDoc().id, Number(v)); say(t("act.locked")); toast(t("act.locked")); },
  "edit-text"() { state.editingText = currentReading().text.replace("\uFEFF", ""); },
  async again() { const text = state.editingText!; await read(currentDoc(), text); state.editingText = text; },
  async restore() { await read(currentDoc()); state.editingText = null; },
  break(v) {
    const w = ws(), d = currentDoc();
    if (v === "duplicate") state.refused = w.accept(d.sha256) ? null : "DUPLICATE";
    else if (v === "program") { const r = inspect("invoice.pdf", new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03])); state.refused = r.ok ? null : r.refusal; }
    else {
      const blank: Line = { draft: {} as never, proposed: {} as never, confirmed: null, entry: null, error: null };
      state.refused = v === "model" ? refusal(() => lockEntry(MODEL, w.ledger.history[0]!, w.ledger.history[0]!.fx, { id: "x", at: DEMO_NOW })) : refusal(() => w.lock(blank));
    }
    if (state.refused) say(t(`err.${state.refused}` as MessageKey));
  },
  fix(v) { state.correcting = v; state.correctError = null; },
  "cancel-fix"() { state.correcting = null; },
  "save-fix"(v) {
    const input = document.getElementById(`fix-${v}`) as HTMLInputElement;
    const entry = ws().ledger.history.find((e) => e.entryId === v)!;
    try { ws().correct(entry, input.value.trim()); state.correcting = null; say(t("ledger.correction")); } catch (e) { state.correctError = (e as { code: string }).code; }
  },
  scheme(v) { ws().choice = { schemeId: v, own: null }; state.choiceError = null; window.scrollTo(0, 0); },
  own() {
    const own = percentIn(toLatinDigits((document.getElementById("percent") as HTMLInputElement).value));
    state.choiceError = own === null ? "BAD_PERCENT" : null;
    if (own !== null) { ws().choice = { schemeId: null, own }; window.scrollTo(0, 0); }
  },
  "own-off"() { ws().choice = { schemeId: null, own: null }; state.choiceError = null; },
  async run() {
    state.running = true; render();
    await new Promise((r) => setTimeout(r, 30));
    const start = performance.now();
    const gateway = new ExtractionGateway({ providers: [new MockProvider()], limits: { callsPerDay: 1000, microUsdPerDay: 10_000_000n } });
    const go = async (name: "dev" | "holdout") => {
      const scores: CaseScore[] = [];
      for (const c of demo[name]) scores.push(scoreCase(c, await gateway.extract({ tenantId: `eval-${name}`, regionId: REGIONS[c.country], countryCode: c.country }, byId.get(c.id)!.text)));
      return scores;
    };
    const dev = await go("dev"), holdout = await go("holdout");
    const gates = await Promise.all(GATES.map((g) => g.run()));
    state.run = { dev, holdout, gates, ms: Math.round(performance.now() - start) };
    state.running = false;
  },
};

app.addEventListener("click", async (event) => {
  const b = (event.target as Element).closest<HTMLElement>("[data-act]");
  if (!b) return;
  const act = b.dataset.act!;
  if (act === "jump") { land(`#${b.dataset.v} h2`); document.getElementById(b.dataset.v!)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); return; }
  await ACTIONS[act]!(b.dataset.v ?? "");
  render();
  if (act === "trial-confirm") document.getElementById("trial-lock")?.focus({ preventScroll: true });
  if (act === "trial-lock") document.getElementById("trial-again")?.focus({ preventScroll: true });
  if (act === "trial-again") document.getElementById("trial-confirm")?.focus({ preventScroll: true });
  if (act === "sample-page") document.getElementById("view-page")?.focus({ preventScroll: true });
  if (act === "fix") document.getElementById(`fix-${b.dataset.v}`)?.focus();
  if (act === "edit-text") document.getElementById("raw")?.focus();
  if (act === "edit-line" || act === "unconfirm") document.getElementById(`amount-${currentDoc().id}-${b.dataset.v}`)?.focus({ preventScroll: true });
  if (act === "lock") (document.getElementById("ln-on") ?? document.getElementById("done"))?.focus({ preventScroll: true });
  if (act === "lock" || act === "line" || act === "confirm") document.querySelector(".fields")?.classList.add("enter");
  if (act === "line") document.getElementById(`ok-${currentDoc().id}-${b.dataset.v}`)?.focus({ preventScroll: true });
  if (act === "confirm") document.getElementById(`k-${currentDoc().id}-${b.dataset.v}`)?.focus({ preventScroll: true });
  if (act === "break") document.getElementById("refused")?.scrollIntoView({ block: "nearest" });
  if (act === "doc" || act === "list") window.scrollTo(0, 0);
});
app.addEventListener("change", async (event) => {
  const el = event.target as HTMLSelectElement;
  if (el.id !== "country") return;
  await ACTIONS.country!(el.value); render(); window.scrollTo(0, 0);
});
// Typing changes the draft without redrawing, so the caret stays where it is.
app.addEventListener("input", (event) => {
  const el = event.target as HTMLInputElement;
  if (el.id === "raw") { state.editingText = el.value; return; }
  const field = el.dataset.field as "date" | undefined;
  if (!field) return;
  const line = currentReading().lines[Number(el.dataset.v)]!;
  const value = field === ("description" as string) ? el.value : toLatinDigits(el.value);
  line.draft = { ...line.draft, [field]: value === "" && field !== ("description" as string) ? null : value };
  el.closest(".f")!.classList.toggle("mine", line.draft[field] !== line.proposed[field] && value !== "");
  if (field !== "date" || isIsoDate(value)) el.closest(".f")!.classList.toggle("need", value === "" && field !== ("description" as string));
});
app.addEventListener("toggle", (event) => {
  const d = event.target as HTMLDetailsElement;
  if (!d.dataset?.fold) return;
  if (d.open) state.open.add(d.dataset.fold); else state.open.delete(d.dataset.fold);
}, true);

async function route(): Promise<void> {
  const wanted = location.hash.slice(1) as View, known = wanted === CORNER || (VIEWS as readonly string[]).includes(wanted);
  // The language may have changed with the country since the website was last on screen.
  if (!known) await ensureTrial();
  openView(known ? wanted : "home");
  if (landing) { land(landing); landing = null; }
}
window.addEventListener("hashchange", () => void route());

/** The first page of each country is already read, so the demo opens in the middle of the work. */
async function ensureFirst(): Promise<void> {
  const first = byId.get(DOCUMENTS[state.country][0]!.id)!;
  if (!ws().readings.has(first.id)) await read(first);
}
/** The website runs one line through the same steps, in a workspace of its own. */
async function ensureTrial(again = false): Promise<void> {
  const { lang } = state;
  if (!again && state.trial?.lang === lang) return;
  const [country, doc] = lang === "ar" ? ["EG", "d10"] as const : ["GB", "d09"] as const;
  const space = new Workspace(country);
  const { lines } = await space.read(doc, byId.get(doc)!.text);
  if (state.lang === lang || !state.trial) state.trial = { lang, space, doc, line: lines[0]! };
}
async function start(kept?: { country?: CountryCode; lang?: Lang }): Promise<void> {
  if (kept?.country && COUNTRIES.includes(kept.country)) state.country = kept.country;
  state.lang = kept?.lang === "en" || kept?.lang === "ar" ? kept.lang : DEFAULT_LANG[state.country];
  await ensureFirst();
  await route();
}
declare global { interface Window { claude?: { hot?: { ready?: (f: (d: unknown) => void) => void; snapshot?: (f: () => unknown) => void; data?: unknown } } } }
const hot = window.claude?.hot;
if (hot?.ready) hot.ready((d) => void start((d ?? {}) as never)); else void start((hot?.data ?? {}) as never);
