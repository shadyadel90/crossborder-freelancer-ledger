import demo from "virtual:demo";
import { ExtractionGateway, MockProvider, microUsdToText } from "@ledger/ai";
import { type CountryCode, type LockedEntry, isIsoDate, lockEntry, rateToString, upcomingDeadlines } from "@ledger/domain";
import { REGION_OF, inspect } from "@ledger/files";
import { DEFAULT_LANG, type Lang, type MessageKey, localeFor } from "@ledger/i18n";
import { type EntryModel, type LineModel, createViews, esc, toLatinDigits } from "@ledger/ui";
import { GATES } from "../../../evals/gates.ts";
import { type CaseScore, scoreCase, total } from "../../../evals/score.ts";
import { DEMO_NOW, DEMO_TODAY, DOCUMENTS, type DemoDocument } from "./data.ts";
import { type Line, MODEL, type Reading, Workspace, refusal } from "./store.ts";

const VIEWS = ["overview", "documents", "ledger", "setaside", "calendar", "evals"] as const;
type View = (typeof VIEWS)[number];
const COUNTRIES: readonly CountryCode[] = ["EG", "GB", "US"];
const NAV_ICON: Record<View, string> = { overview: "layout-dashboard", documents: "files", setaside: "scissors-line-dashed", ledger: "book-open", calendar: "calendar", evals: "list-checks" };
const byId = new Map(demo.documents.map((d) => [d.id, d]));
const spaces = Object.fromEntries(COUNTRIES.map((c) => [c, new Workspace(c)])) as Record<CountryCode, Workspace>;

interface EvalRun { dev: CaseScore[]; holdout: CaseScore[]; gates: boolean[]; ms: number }
const state = {
  country: "EG" as CountryCode, lang: "ar" as Lang, view: "home" as View | "home",
  doc: { EG: DOCUMENTS.EG[0]!.id, GB: DOCUMENTS.GB[0]!.id, US: DOCUMENTS.US[0]!.id } as Record<CountryCode, string>,
  listOpen: false, editingText: null as string | null, refused: null as string | null,
  open: new Set<string>(["trace-raw"]), correcting: null as string | null, correctError: null as string | null,
  run: null as EvalRun | null, running: false,
  trial: null as { lang: Lang; space: Workspace; doc: string; line: Line } | null,
};
const ws = () => spaces[state.country];
const locale = () => localeFor(state.lang, state.country);
const views = createViews({ lang: () => state.lang, locale, icons: demo.icons, open: state.open });
const { langPick, notice, pageStatus, readingView, traceSteps, arithmetic, setAsideView, ledgerList, correction, calendarView, overviewView } = views;
const { t, icon, amount, copied, day, data, note, ltr, list, fold, code } = views.kit;

function shell(content: string): string {
  const w = ws();
  return `
<header class="top">
  <a class="brand" id="brand" href="#home">${esc(t("app.name"))}</a>
  <div class="pick" role="group" aria-label="${esc(t("country.pick"))}">${COUNTRIES.map((c) => `
    <button id="c-${c}" data-act="country" data-v="${c}" aria-pressed="${c === state.country}" aria-label="${esc(`${t(`country.${c}`)}, ${t(`continent.${c}`)}`)}"><span class="long">${esc(t(`country.${c}`))}</span><span class="tight">${esc(t(`short.${c}`))}</span><small>${esc(t(`continent.${c}`))}</small></button>`).join("")}
  </div>
  ${langPick()}
</header>
${views.nav(VIEWS.map((v) => ({ view: v, label: `nav.${v}` as const, icon: NAV_ICON[v] })), state.view, `${esc(t("workspace", { region: "" })).trim()} ${ltr(REGION_OF[w.country])}<br>${t("workspace.clock", { date: day(DEMO_TODAY) })}`)}
<main id="main">
  ${notice()}
  ${content}
</main>`;
}

const status = (id: string) => {
  const r = ws().readings.get(id);
  return pageStatus(r ? r.lines.length : null, r?.lines.filter((l) => l.entry).length ?? 0);
};
/** The shared screens draw plain models. These turn a line and an entry of the demo into them. */
function lineModel(docId: string, l: Line, index: number): LineModel {
  const seen = l.confirmed ? l.entry ? { entry: l.entry, effect: null } : ws().preview(l) : null;
  return { key: `${docId}-${index}`, index, proposed: l.proposed, draft: l.draft, error: l.error, checked: l.confirmed, landing: seen && { fx: seen.entry.fx, home: seen.entry.home, effect: seen.effect }, locked: l.entry !== null };
}
const entryModel = (w: Workspace) => {
  const replaced = new Set(w.ledger.history.map((e) => e.correctsEntryId));
  return (e: LockedEntry): EntryModel => ({ ...e, replaced: replaced.has(e.entryId), readBy: w.readBy.get(e.entryId) ?? null });
};
const reading = (docId: string, r: Reading) => ({ text: r.text, flags: r.result.flags, trace: r.result.trace, lines: r.lines.map((l, i) => lineModel(docId, l, i)) });

function documentsView(): string {
  const id = state.doc[state.country];
  const list = DOCUMENTS[state.country].map((m) => {
    const d = byId.get(m.id)!, s = status(m.id);
    return `<li><button id="d-${m.id}" class="file" data-act="doc" data-v="${m.id}" ${m.id === id ? 'aria-current="true"' : ""}>
      ${icon(d.kind === "csv" ? "sheet" : d.kind === "pdf" ? "file-text" : "image")}
      <span><strong>${esc(m.about[state.lang])}</strong><small>${esc(t(`kind.${d.kind}`))}</small></span>
      <em class="${s.cls}">${esc(t(s.key))}</em></button></li>`;
  }).join("");
  return `
  <div class="head"><h1>${esc(t("docs.title"))}</h1><p>${esc(t("docs.sub"))}</p></div>
  <div class="docs ${state.listOpen ? "listing" : ""}">
    <ul class="files">${list}</ul>
    <section class="desk">
      <button id="back" class="quiet back" data-act="list">${icon("arrow-left", "flip")}${esc(t("docs.back"))}</button>
      ${desk(byId.get(id)!)}
    </section>
  </div>`;
}

function paper(d: DemoDocument): string {
  const about = DOCUMENTS[state.country].find((m) => m.id === d.id)!.about[state.lang];
  return `<figure class="paper">
    ${d.image ? `<img src="${d.image}" alt="${esc(about)}">` : `<pre dir="auto" tabindex="0">${esc(d.text.replace("\uFEFF", ""))}</pre>`}
    <figcaption>${ltr(d.file)}</figcaption></figure>`;
}

function desk(d: DemoDocument): string {
  const r = ws().readings.get(d.id);
  return `
  <div class="pair ${d.kind === "photo" ? "beside" : "stacked"}">
    ${paper(d)}
    <div class="fields">
      <h2>${esc(t("fields.title"))}</h2>
      ${r ? readingView(reading(d.id, r)) : `<p class="soft">${esc(t("docs.toread"))}</p><button id="read" class="main" data-act="read">${esc(t("docs.read"))}</button>`}
    </div>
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
  return `<section class="trace"><div class="trace-head"><h2>${esc(t("trace.title"))}</h2><p class="mode">${esc(t("trace.mock"))}</p><a class="aside-link" href="#evals">${esc(t("home.results"))}</a></div>
    <p class="soft">${esc(t("trace.mocknote"))}</p><ol class="steps">${out.join("")}</ol></section>`;
}

function breakView(): string {
  return `<section class="break"><h2>${esc(t("break.title"))}</h2><p class="soft">${esc(t("break.note"))}</p>
    <div class="acts">${(["unconfirmed", "model", "duplicate", "program"] as const).map((k) => `<button id="b-${k}" class="plainbtn" data-act="break" data-v="${k}">${esc(t(`break.${k}`))}</button>`).join("")}</div>
    ${state.refused ? `<p class="alert" id="refused">${icon("x")}<span>${esc(t(`err.${state.refused}` as MessageKey))} ${ltr(`(${state.refused})`)}</span></p>` : ""}</section>`;
}

function ledgerView(): string {
  const w = ws(), model = entryModel(w);
  const rows = [...w.ledger.history].sort((a, b) => b.date.localeCompare(a.date) || b.entryId.localeCompare(a.entryId)).map(model);
  return `
  <div class="head"><h1>${esc(t("ledger.title"))}</h1><p>${esc(t("ledger.sub"))}</p></div>
  ${ledgerList(w.pack.homeCurrency, rows, (e) => correction(e, state.correcting === e.entryId, state.correctError))}`;
}
const deadlines = () => upcomingDeadlines(ws().pack, DEMO_TODAY);
const calendar = () => calendarView({ pack: ws().pack, today: DEMO_TODAY, now: DEMO_NOW, deadlines: deadlines() }, t("cal.sub", { date: day(DEMO_TODAY, "full") }));
const setAside = () => setAsideView({ pack: ws().pack, setAside: ws().setAside(), taxYear: ws().taxYear, used: ws().ledger.effective.length });
function overview(): string {
  const w = ws(), waiting = w.waiting(), model = entryModel(w);
  return overviewView({
    pack: w.pack, today: DEMO_TODAY, taxYear: w.taxYear, setAside: w.setAside(), waitingCount: waiting.length, deadlines: deadlines().slice(0, 3), income: w.income(),
    waiting: waiting.map(({ docId, index, line }) => ({ docId, index, fields: line.draft, checked: line.confirmed })),
    unreadable: [...w.readings.values()].filter((r) => !r.lines.length).length, unread: DOCUMENTS[state.country].filter((d) => !w.readings.has(d.id)).length,
    conversions: [...w.ledger.effective].filter((e) => e.fx.source !== "IDENTITY").sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4).map(model),
  });
}

function evalsView(): string {
  const live = state.run, saved = demo.report.sets;
  const pick = (k: "dev" | "holdout") => (live ? { totals: total(live[k]), cases: live[k] } : saved[k]);
  const blind = pick("holdout"), dev = pick("dev");
  const gates = GATES.map((g, i) => ({ id: g.id, claim: g.claim, pass: live ? live.gates[i]! : demo.report.gates[i]!.pass }));
  const cost = BigInt(blind.totals.costMicroUsd) + BigInt(dev.totals.costMicroUsd);
  const count = demo.dev.length + demo.holdout.length;
  type Row = (typeof blind.cases)[number];
  const docs = (cases: readonly Row[]) => `<ul class="results">${cases.map((c) => {
    const n = c.right + c.blank + c.wrong || 1, w = (x: number) => (100 * x) / n;
    return `<li><span class="name">${ltr(c.file)}</span><span class="${c.pass ? "good" : "bad"}">${icon(c.pass ? "check" : "x")}${esc(t(c.pass ? "evals.pass" : "evals.miss"))}</span>
      <span class="bar" role="img" aria-label="${c.right} ${esc(t("evals.right"))}, ${c.blank} ${esc(t("evals.blank"))}, ${c.wrong} ${esc(t("evals.wrong"))}"><i class="r" style="width:${w(c.right)}%"></i><i class="b" style="width:${w(c.blank)}%"></i><i class="w" style="width:${w(c.wrong)}%"></i></span>
      ${c.notes.length ? `<details data-fold="ev-${c.id}" ${state.open.has(`ev-${c.id}`) ? "open" : ""}><summary>${icon("chevron-right", "chev flip")}${c.notes.length}</summary>${list(c.notes)}</details>` : "<span></span>"}</li>`;
  }).join("")}</ul>`;
  const set = (title: MessageKey, note: MessageKey, s: typeof blind, big = false) => `<section class="set ${big ? "lead" : ""}"><p class="score"><b>${ltr(`${s.totals.passed}/${s.totals.documents}`)}</b>${esc(t(title))}</p><p class="soft">${esc(t(note))}</p>
    <p class="tally"><span class="r">${s.totals.right} ${esc(t("evals.right"))}</span><span class="b">${s.totals.blank} ${esc(t("evals.blank"))}</span><span class="w">${s.totals.wrong} ${esc(t("evals.wrong"))}</span><span>${esc(t("evals.missed", { n: s.totals.missedLines }))}</span><span>${esc(t("evals.extra", { n: s.totals.extraLines }))}</span></p>${docs(s.cases)}</section>`;
  return `
  <div class="head"><h1>${esc(t("evals.title"))}</h1><p class="alert">${icon("triangle-alert")}${esc(t("evals.warn"))}</p></div>
  <div class="runbar"><button id="run" class="main" data-act="run" ${state.running ? "disabled" : ""}>${esc(t(state.running ? "evals.running" : "evals.run", { n: count }))}</button>
    <p>${live ? esc(t("evals.live", { ms: live.ms })) : t("evals.saved", { date: day(demo.report.ranAt) })}<br>${esc(t("evals.cost"))}: ${ltr(`${cost} micro-USD (${microUsdToText(cost)})`)}</p></div>
  <div class="sets">${set("evals.blind", "evals.blind.note", blind, true)}
    <section class="set"><p class="score"><b>${ltr(`${gates.filter((g) => g.pass).length}/${gates.length}`)}</b>${esc(t("evals.gates"))}</p><p class="soft">${esc(t("evals.gates.note"))}</p>
      <ul class="gates">${gates.map((g) => `<li>${icon(g.pass ? "check" : "x", g.pass ? "good" : "bad")}<span>${note(g.claim)}</span></li>`).join("")}</ul></section>
    ${set("evals.dev", "evals.dev.note", dev)}</div>`;
}

/** The website. Its middle is not a picture of the product: it is the product, on one line. */
function siteView(): string {
  const blind = demo.report.sets.holdout.totals, gates = demo.report.gates;
  const go = (id: string, cls: string, act: string) => `<button id="${id}" class="${cls}" data-act="enter" data-v="${state.country}">${esc(t("home.open"))}${icon("arrow-right", "flip")}</button>${act}`;
  return `
<header class="site-top"><a class="brand" id="brand" href="#home">${esc(t("app.name"))}</a>
  <nav aria-label="${esc(t("app.name"))}"><button id="j-how" data-act="jump" data-v="how">${esc(t("home.how"))}</button><button id="j-where" data-act="jump" data-v="where">${esc(t("home.countries"))}</button><button id="j-reads" data-act="jump" data-v="reads">${esc(t("home.results"))}</button></nav>
  ${langPick()}</header>
<main id="main">
  <section class="hero"><h1>${esc(t("home.title"))}</h1><div><p class="lede">${esc(t("home.sub"))}</p>
    <div class="acts">${go("enter-top", "main", `<a class="plainbtn" id="try" href="#documents">${esc(t("home.try"))}</a>`)}</div>
    <p class="soft">${esc(t("home.status"))}</p></div></section>
  ${counterView()}
  ${notice()}
  <section class="where-list" id="where"><div class="intro"><h2>${esc(t("home.three"))}</h2><p class="soft">${esc(t("home.three.sub"))}</p></div>
    <ul>${COUNTRIES.map((c) => {
      const p = spaces[c].pack, d = upcomingDeadlines(p, DEMO_TODAY)[0]!;
      return `<li><h3>${esc(t(`country.${c}`))}</h3><p>${t("home.books", { currency: ltr(p.homeCurrency) })}<br><span class="soft">${p.buckets.map((b) => esc(t(b.labelKey as MessageKey))).join(state.lang === "ar" ? "، " : ", ")}</span></p>
        <p><span class="soft">${esc(t("home.next"))}</span> ${day(d.date)}<br><span class="soft">${esc(t(d.rule.labelKey as MessageKey))}${d.rule.confidence === "unconfirmed" ? `. ${esc(t("cal.unconfirmed"))}` : ""}</span></p>
        <button id="go-${c}" class="plainbtn" data-act="enter" data-v="${c}">${esc(t("home.go", { country: t(`country.${c}`) }))}</button></li>`;
    }).join("")}</ul></section>
  <section class="refuses"><div class="intro"><h2>${esc(t("home.refuses"))}</h2></div>
    <dl>${([1, 2, 3, 4] as const).map((n) => `<div><dt>${esc(t(`home.no${n}`))}</dt><dd>${esc(t(`home.no${n}.why`))}</dd></div>`).join("")}</dl></section>
  <section class="reads" id="reads"><div class="intro"><h2>${esc(t("home.reads"))}</h2></div>
    <div><p class="tallies"><span><b>${ltr(`${blind.passed}/${blind.documents}`)}</b>${esc(t("home.blind"))}</span><span><b>${ltr(`${gates.filter((g) => g.pass).length}/${gates.length}`)}</b>${esc(t("home.rules"))}</span></p>
      <p>${esc(t("home.reads.note"))}</p><a class="aside-link" href="#evals">${esc(t("home.each"))}</a></div></section>
  <section class="missing"><div class="intro"><h2>${esc(t("home.missing"))}</h2></div>
    <ul>${([1, 2, 3, 4, 5] as const).map((n) => `<li>${esc(t(`home.miss${n}`))}</li>`).join("")}</ul></section>
</main>
<footer><p>${esc(t("app.name"))}. ${esc(t("home.status"))}</p><p class="soft">${esc(t("home.foot"))}</p>${go("enter-end", "main", "")}</footer>`;
}

function counterView(): string {
  const { space, doc, line } = state.trial!, d = byId.get(doc)!, r = space.readings.get(doc)!;
  const seen = line.confirmed ? line.entry ? { entry: line.entry, effect: null } : space.preview(line) : null;
  const row = (l: Line, live: boolean) => `<li class="${l.confirmed ? "ink" : "copy"} ${live ? "" : "rest"}"><span class="date"><bdi>${day(l.draft.date!)}</bdi></span><span>${data(l.draft.description)}</span><strong>${copied(l.draft.amount!, l.draft.currency!, l.draft.direction === "out")}</strong></li>`;
  return `<section class="counter" id="how" aria-label="${esc(t("home.how"))}">
    <div class="pane sheet"><h2>${esc(t("home.page"))}</h2><div class="paper receipt" tabindex="0"><img src="${d.image}" alt="${esc(Object.values(DOCUMENTS).flat().find((m) => m.id === doc)!.about[state.lang])}"></div></div>
    <div class="pane carbon"><h2>${esc(t("home.copy"))}</h2><ol>${r.lines.map((l) => row(l, l === line)).join("")}</ol>
      <p class="soft">${esc(t("fields.note"))}</p>
      ${line.confirmed ? `<p class="stamp">${icon("check")}${esc(t("trace.human.sum", { done: 1, all: r.lines.length }))}</p>` : `<button id="trial-confirm" class="main" data-act="trial-confirm">${icon("check")}${esc(t("act.confirm"))}</button>`}</div>
    <div class="pane book"><h2>${esc(t(seen?.effect ? "home.preview" : "home.book"))}</h2>${seen ? `
      <p class="landing receipt-total">${amount(seen.entry.home)}</p>
      <p>${amount(seen.entry.amount)}<br><span class="fx-rate">${ltr(`1 ${seen.entry.fx.base} = ${rateToString(seen.entry.fx)} ${seen.entry.fx.quote}`)}</span><br><span class="soft">${t("line.sample", { date: `<bdi>${day(seen.entry.fx.asOf)}</bdi>` })}</span></p>
      ${seen.effect ? `<p>${esc(t("home.lead"))}<br><strong class="receipt-total">${amount(seen.effect, true)}</strong></p><button id="trial-lock" class="main" data-act="trial-lock">${icon("lock")}${esc(t("act.lock"))}</button>`
        : `<p>${esc(t("over.aside"))}<br><strong class="receipt-total">${amount(space.setAside().total)}</strong><br><span class="soft">${esc(t("home.keeps"))}</span></p><div class="acts"><p class="stamp">${icon("lock")}${esc(t("act.locked"))}</p><button id="trial-again" class="quiet" data-act="trial-again">${esc(t("home.again"))}</button></div>`}`
      : `<p class="blank">${esc(t("home.empty"))}</p>`}</div>
  </section>`;
}

const app = document.getElementById("app")!;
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
  state.view = v; state.refused = null; state.correcting = null;
  render();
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
    // On the website the specimen and the way in follow the language. Inside, the country stays put.
    if (state.view === "home") { if (v === "ar") state.country = "EG"; else if (state.country === "EG") state.country = "GB"; await ensureFirst(); await ensureTrial(); }
  },
  async enter(v) { state.country = v as CountryCode; await ensureFirst(); follow("overview"); },
  "open-doc"(v) { state.doc[state.country] = v; state.listOpen = false; state.editingText = null; follow("documents"); },
  "open-entry"(v) { state.open.add(v); follow("ledger", `[data-fold="${v}"] > summary`); },
  "trial-confirm"() { state.trial!.space.confirm(state.trial!.line); say(t("act.confirm")); toast(t("act.confirm")); },
  "trial-lock"() { state.trial!.space.lock(state.trial!.line); say(t("act.locked")); toast(t("act.locked")); },
  async "trial-again"() { await ensureTrial(true); },
  list() { state.listOpen = true; },
  doc(v) { state.doc[state.country] = v; state.listOpen = false; state.editingText = null; state.refused = null; },
  async read() { await read(currentDoc()); say(t("docs.waiting")); },
  confirm(v) {
    const line = currentReading().lines[Number(v)]!;
    ws().confirm(line);
    say(line.error ? t(`err.${line.error}` as MessageKey) : t("trace.human"));
    if (!line.error) toast(t("trace.human"));
  },
  unconfirm(v) { currentReading().lines[Number(v)]!.confirmed = null; },
  lock(v) { ws().lock(currentReading().lines[Number(v)]!); say(t("act.locked")); toast(t("act.locked")); },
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
  async run() {
    state.running = true; render();
    await new Promise((r) => setTimeout(r, 30));
    const start = performance.now();
    const gateway = new ExtractionGateway({ providers: [new MockProvider()], limits: { callsPerDay: 1000, microUsdPerDay: 10_000_000n } });
    const go = async (name: "dev" | "holdout") => {
      const scores: CaseScore[] = [];
      for (const c of demo[name]) scores.push(scoreCase(c, await gateway.extract({ tenantId: `eval-${name}`, regionId: REGION_OF[c.country], countryCode: c.country }, byId.get(c.id)!.text)));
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
  if (act === "fix") document.getElementById(`fix-${b.dataset.v}`)?.focus();
  if (act === "edit-text") document.getElementById("raw")?.focus();
  if (act === "confirm") document.getElementById(`k-${currentDoc().id}-${b.dataset.v}`)?.focus({ preventScroll: true });
  if (act === "break") document.getElementById("refused")?.scrollIntoView({ block: "nearest" });
  if (act === "doc" || act === "country" || act === "list") window.scrollTo(0, 0);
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
  const wanted = location.hash.slice(1) as View;
  // The language may have changed with the country since the website was last on screen.
  if (!VIEWS.includes(wanted)) await ensureTrial();
  openView(VIEWS.includes(wanted) ? wanted : "home");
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
