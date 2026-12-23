import demo from "virtual:demo";
import { ExtractionGateway, MockProvider, type TraceStep, microUsdToText } from "@ledger/ai";
import {
  type CountryCode, CURRENCIES, type Deadline, DISCLAIMER, type LockedEntry, type Money, addDays, isIsoDate, lockEntry, money, exponentOf,
  rateToString, reminderTimes, upcomingDeadlines,
} from "@ledger/domain";
import { REGION_OF, inspect } from "@ledger/files";
import { DEFAULT_LANG, type Lang, type MessageKey, formatAmount, formatDate, localeFor, packNote, plural, translate } from "@ledger/i18n";
import { GATES } from "../../../evals/gates.ts";
import { type CaseScore, scoreCase, total } from "../../../evals/score.ts";
import { DEMO_NOW, DEMO_TODAY, DOCUMENTS, type DemoDocument } from "./data.ts";
import { type Line, MODEL, type Reading, Workspace, refusal } from "./store.ts";

const VIEWS = ["documents", "setaside", "ledger", "calendar", "evals"] as const;
type View = (typeof VIEWS)[number];
const COUNTRIES: readonly CountryCode[] = ["EG", "GB", "US"];
const NAV_ICON: Record<View, string> = { documents: "files", setaside: "scissors-line-dashed", ledger: "book-open", calendar: "calendar", evals: "list-checks" };
const byId = new Map(demo.documents.map((d) => [d.id, d]));
const spaces = Object.fromEntries(COUNTRIES.map((c) => [c, new Workspace(c)])) as Record<CountryCode, Workspace>;

interface EvalRun { dev: CaseScore[]; holdout: CaseScore[]; gates: boolean[]; ms: number }
const state = {
  country: "EG" as CountryCode, lang: "ar" as Lang, view: "documents" as View,
  doc: { EG: DOCUMENTS.EG[0]!.id, GB: DOCUMENTS.GB[0]!.id, US: DOCUMENTS.US[0]!.id } as Record<CountryCode, string>,
  listOpen: false, editingText: null as string | null, refused: null as string | null,
  open: new Set<string>(["trace-raw"]), correcting: null as string | null, correctError: null as string | null,
  run: null as EvalRun | null, running: false,
};
const ws = () => spaces[state.country];
const locale = () => localeFor(state.lang, state.country);
const t = (key: MessageKey, values?: Record<string, string | number>) => translate(locale(), key, values);

/** Everything that did not come from this file goes through here before it meets markup. */
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = (name: string, cls = "") => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${demo.icons[name]}</svg>`;
/** Amounts are always read left to right, with their currency code, whatever surrounds them. */
const amount = (m: Money, sign = false) => `<bdi dir="ltr" class="amt">${sign && m.minor > 0n ? "+" : ""}${formatAmount(m)} <span class="cur">${m.currency}</span></bdi>`;
const plain = (m: Money) => `\u2066${formatAmount(m)} ${m.currency}\u2069`;
const day = (d: string, style?: "full" | "short") => esc(formatDate(locale(), d, style));
const data = (s: string) => `<bdi>${esc(s)}</bdi>`;
/** Text that rule packs and rules carry in English, in the language on screen. */
const note = (s: string) => esc(packNote(state.lang, s));
const ltr = (s: string) => `<bdi dir="ltr">${esc(s)}</bdi>`;

function shell(content: string): string {
  const w = ws();
  return `
<header class="top">
  <div class="brand">${esc(t("app.name"))}</div>
  <div class="pick" role="group" aria-label="${esc(t("country.pick"))}">${COUNTRIES.map((c) => `
    <button id="c-${c}" data-act="country" data-v="${c}" aria-pressed="${c === state.country}" aria-label="${esc(`${t(`country.${c}`)}, ${t(`continent.${c}`)}`)}"><span class="long">${esc(t(`country.${c}`))}</span><span class="tight">${esc(t(`short.${c}`))}</span><small>${esc(t(`continent.${c}`))}</small></button>`).join("")}
  </div>
  <div class="pick lang" role="group" aria-label="${esc(t("lang.pick"))}">
    <button id="l-en" data-act="lang" data-v="en" lang="en" aria-pressed="${state.lang === "en"}">English</button>
    <button id="l-ar" data-act="lang" data-v="ar" lang="ar" aria-pressed="${state.lang === "ar"}">العربية</button>
  </div>
</header>
<nav class="nav" aria-label="${esc(t("app.name"))}">${VIEWS.map((v) => `
  <a id="n-${v}" href="#${v}" ${v === state.view ? 'aria-current="page"' : ""}>${icon(NAV_ICON[v])}<span>${esc(t(`nav.${v}`))}</span></a>`).join("")}
  <p class="where">${esc(t("workspace", { region: "" })).trim()} ${ltr(REGION_OF[w.country])}<br>${t("workspace.clock", { date: day(DEMO_TODAY) })}</p>
</nav>
<main id="main">
  <aside class="notice">
    ${state.lang === "ar" ? `<p class="legal">تقديرات فقط. ليست استشارة ضريبية أو قانونية أو محاسبية مرخّصة. تلزم مراجعة كل حزمة قواعد مع محاسب مرخّص في بلدك.</p>` : ""}
    <p class="${state.lang === "ar" ? "" : "legal"}" lang="en" dir="ltr">${esc(DISCLAIMER)}</p>
    <p class="soft">${esc(t("app.sample"))}</p>
  </aside>
  ${content}
</main>`;
}

const status = (id: string): { key: MessageKey; cls: string } => {
  const r = ws().readings.get(id);
  if (!r) return { key: "docs.toread", cls: "todo" };
  if (!r.lines.length) return { key: "docs.nothing", cls: "warn" };
  return r.lines.every((l) => l.entry) ? { key: "docs.locked", cls: "done" } : { key: "docs.waiting", cls: "wait" };
};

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
      ${r ? readingView(d, r) : `<p class="soft">${esc(t("docs.toread"))}</p><button id="read" class="main" data-act="read">${esc(t("docs.read"))}</button>`}
    </div>
  </div>
  ${r ? traceView(d, r) : ""}
  ${r ? breakView() : ""}`;
}

function readingView(d: DemoDocument, r: Reading): string {
  if (!r.lines.length) return `<p class="alert">${icon("triangle-alert")}${esc(t("fields.none"))}</p>`;
  return `
    ${r.result.flags.length ? `<p class="alert">${icon("triangle-alert")}${esc(t("fields.flag"))}</p>` : ""}
    <p class="soft legend">${esc(t("fields.note"))}</p>
    <ol class="lines">${r.lines.map((l, i) => lineView(d.id, l, i)).join("")}</ol>`;
}

const FIELD_ERROR: Record<string, string> = { BAD_DATE: "date", FUTURE_DATE: "date", BAD_CURRENCY: "currency", BAD_AMOUNT: "amount", BAD_DIRECTION: "direction" };

function lineView(docId: string, l: Line, i: number): string {
  const key = `${docId}-${i}`;
  if (l.confirmed) {
    const c = l.confirmed, { entry, effect } = l.entry ? { entry: l.entry, effect: null } : ws().preview(l);
    const same = entry.fx.source === "IDENTITY";
    return `<li class="line ink">
      <div class="sum"><span>${day(c.date)}</span><span class="what-for">${data(c.description)}</span><span>${esc(t(c.direction === "in" ? "field.in" : "field.out"))}</span><strong>${amount(c.amount)}</strong></div>
      <div class="convert"><span>${same ? esc(t("line.same")) : `${ltr(`1 ${entry.fx.base} = ${rateToString(entry.fx)} ${entry.fx.quote}`)}<br><small>${t("line.sample", { date: day(entry.fx.asOf) })}</small>`}</span>
        <span class="lands">${esc(t("line.home"))} <strong>${amount(entry.home)}</strong>${effect ? `<br><small>${t("line.effect", { amount: amount(effect, true) })}</small>` : ""}</span>
      ${l.entry ? `<p class="stamp">${icon("lock")}${esc(t("act.locked"))}</p>` : `<div class="acts"><button id="k-${key}" class="main" data-act="lock" data-v="${i}">${icon("lock")}${esc(t("act.lock"))}</button><button id="u-${key}" class="quiet" data-act="unconfirm" data-v="${i}">${esc(t("act.edit"))}</button></div>`}</div>
    </li>`;
  }
  const f = l.draft;
  const wrap = (name: "date" | "description" | "direction" | "amount" | "currency", control: string, hint = "") => {
    const blank = f[name] === null;
    const bad = l.error && FIELD_ERROR[l.error] === name;
    const note = bad ? t(`err.${l.error}` as MessageKey) : blank ? t(`blank.${name}` as MessageKey) : hint;
    return `<div class="f f-${name} ${blank || bad ? "need" : f[name] !== l.proposed[name] ? "mine" : ""}"><label for="${name}-${key}">${esc(t(`field.${name}`))}</label>${control}${note ? `<small id="h-${name}-${key}">${esc(note)}</small>` : ""}</div>`;
  };
  const attrs = (name: string) => `id="${name}-${key}" data-field="${name}" data-v="${i}" ${l.error || f[name as "date"] === null ? `aria-describedby="h-${name}-${key}"` : ""} ${l.error && FIELD_ERROR[l.error] === name ? 'aria-invalid="true"' : ""}`;
  return `<li class="line"><div class="grid">
    ${wrap("date", `<input ${attrs("date")} dir="ltr" inputmode="numeric" autocomplete="off" placeholder="YYYY-MM-DD" value="${esc(f.date ?? "")}">`)}
    ${wrap("direction", `<select ${attrs("direction")}>${f.direction === null ? `<option value="">${esc(t("field.choose"))}</option>` : ""}<option value="in" ${f.direction === "in" ? "selected" : ""}>${esc(t("field.in"))}</option><option value="out" ${f.direction === "out" ? "selected" : ""}>${esc(t("field.out"))}</option></select>`)}
    ${wrap("amount", `<input ${attrs("amount")} dir="ltr" inputmode="decimal" autocomplete="off" value="${esc(f.amount ?? "")}">`)}
    ${wrap("currency", `<select ${attrs("currency")} dir="ltr">${f.currency === null ? `<option value=""></option>` : ""}${CURRENCIES.map((c) => `<option ${c === f.currency ? "selected" : ""}>${c}</option>`).join("")}</select>`)}
    ${wrap("description", `<input ${attrs("description")} dir="auto" autocomplete="off" value="${esc(f.description)}">`)}
    <div class="acts"><button id="ok-${key}" class="main" data-act="confirm" data-v="${i}">${icon("check")}${esc(t("act.confirm"))}</button></div></div></li>`;
}

function fold(id: string, cls: string, title: string, summary: string, body: string): string {
  const mark = cls === "ok" ? "check" : cls === "warn" ? "triangle-alert" : cls === "fail" ? "x" : "circle-dashed";
  return `<li class="${cls}"><details data-fold="${id}" ${state.open.has(id) ? "open" : ""}><summary>${icon(mark, "mark")}<span class="stage">${esc(title)}</span><span class="what">${summary}</span>${icon("chevron-right", "chev flip")}</summary><div class="body">${body}</div></details></li>`;
}
const code = (s: string) => `<pre class="code" dir="ltr" tabindex="0">${esc(s)}</pre>`;
const list = (items: readonly string[]) => `<ul class="plain" dir="ltr">${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;

function traceView(d: DemoDocument, r: Reading): string {
  const flagged = new Map<number, string>();
  for (const f of r.result.flags) flagged.set(f.line, f.rule);
  const lines = r.text.replace("\uFEFF", "").split(/\r?\n/);
  const raw = `
    <ol class="rawtext" dir="ltr">${lines.map((l, i) => `<li class="${flagged.has(i) ? "flag" : ""}"><i>${i}</i><span dir="auto">${esc(l) || "&nbsp;"}</span></li>`).join("")}</ol>
    ${state.editingText === null
      ? `<button id="edit-text" class="quiet" data-act="edit-text">${esc(t("act.edit"))}</button>`
      : `<label for="raw">${esc(t("trace.edit"))}</label><textarea id="raw" dir="auto" rows="9" spellcheck="false">${esc(state.editingText)}</textarea><div class="acts"><button id="again" class="main" data-act="again">${esc(t("trace.again"))}</button><button id="restore" class="quiet" data-act="restore">${esc(t("trace.reset"))}</button></div>`}`;
  const n = { chars: r.text.length, lines: lines.length };
  const out = [fold("trace-raw", "ok", t("trace.raw"), esc(t("trace.raw.sum", n)), raw)];
  r.result.trace.forEach((s, i) => { const x = traceStep(s, `trace-${s.stage}-${i}`); if (x) out.push(x); });
  const done = r.lines.filter((l) => l.confirmed).length, locked = r.lines.filter((l) => l.entry);
  out.push(fold("trace-human", r.lines.length && done === r.lines.length ? "ok" : "todo", t("trace.human"), esc(r.lines.length ? t("trace.human.sum", { done, all: r.lines.length }) : t("trace.human.none")), `<p>${esc(t("trace.human.body"))}</p>`));
  out.push(fold("trace-rules", locked.length ? "ok" : "todo", t("trace.rules"), esc(locked.length ? t("trace.rules.sum", { n: locked.length }) : t("trace.rules.wait")),
    `<p>${esc(t("trace.rules.body"))}</p>${locked.length ? code(locked.map((l) => arithmetic(l.entry!)).join("\n\n")) : ""}`));
  return `<section class="trace"><div class="trace-head"><h2>${esc(t("trace.title"))}</h2><p class="mode">${esc(t("trace.mock"))}</p></div>
    <p class="soft">${esc(t("trace.mocknote"))}</p><ol class="steps">${out.join("")}</ol></section>`;
}

/** The conversion as the engine does it: whole numbers, one rounding at the end. */
function arithmetic(e: LockedEntry): string {
  const { fx } = e;
  if (fx.source === "IDENTITY") return `${e.entryId}\n${e.home.minor} minor units of ${e.home.currency}, no conversion`;
  const up = exponentOf(fx.quote), down = exponentOf(fx.base) + fx.rateScale;
  return `${e.entryId}\n${e.amount.minor} x ${fx.rateDigits} x 10^${up} / 10^${down}, half away from zero\n= ${e.home.minor} minor units of ${e.home.currency}`;
}

function traceStep(s: TraceStep, id: string): string | null {
  const d = (s.detail ?? {}) as Record<string, any>;
  const pretty = (x: string) => { try { return JSON.stringify(JSON.parse(x), null, 2); } catch { return x; } };
  switch (s.stage) {
    case "injection": return s.status === "ok" ? fold(id, "ok", t("trace.injection"), esc(t("trace.injection.ok")), "")
      : fold(id, "warn", t("trace.injection"), esc(t("trace.injection.warn", { n: new Set(d.flags.map((f: any) => f.line)).size })), `<ul class="plain">${d.flags.map((f: any) => `<li>${ltr(f.rule)} ${data(f.text)}</li>`).join("")}</ul>`);
    case "cache": return fold(id, "ok", t("trace.cache"), esc(t(d.key && s.summary.startsWith("Same") ? "trace.cache.hit" : "trace.cache.miss")), code(`key ${d.key}...`));
    case "quota": return fold(id, "fail", t("trace.quota"), esc(t("trace.quota.fail")), "");
    case "provider": return s.status === "ok"
      ? fold(id, "ok", t("trace.provider"), t("trace.provider.sum", { name: ltr("offline-mock"), in: d.inputTokens, out: d.outputTokens }), code(pretty(d.reply)))
      : fold(id, "fail", t("trace.provider"), esc(t("trace.provider.fail", { name: "offline-mock" })), code(String(d.message ?? "")));
    case "validation": return s.status === "ok" ? fold(id, "ok", t("trace.validation"), esc(t("trace.validation.ok")), "")
      : fold(id, "warn", t("trace.validation"), esc(t("trace.validation.fail", { n: d.errors.length })), list(d.errors));
    case "repair": return fold(id, s.status, t("trace.repair"), esc(t(s.status === "ok" ? "trace.repair.ok" : "trace.repair.fail")), d.errors ? list(d.errors) : "");
    case "grounding": return s.status === "ok" ? fold(id, "ok", t("trace.grounding"), esc(t("trace.grounding.ok")), "")
      : fold(id, "warn", t("trace.grounding"), esc(t("trace.grounding.warn", { n: d.blanked.length })), list(d.blanked));
    case "cost": return fold(id, "ok", t("trace.cost"), t("trace.cost.sum", { micro: ltr(d.microUsd), usd: ltr(microUsdToText(BigInt(d.microUsd))) }), `<p>${esc(t("evals.spent"))}: ${ltr(microUsdToText(ws().spent))}</p>`);
    default: return null;
  }
}

function breakView(): string {
  return `<section class="break"><h2>${esc(t("break.title"))}</h2><p class="soft">${esc(t("break.note"))}</p>
    <div class="acts">${(["unconfirmed", "model", "duplicate", "program"] as const).map((k) => `<button id="b-${k}" class="plainbtn" data-act="break" data-v="${k}">${esc(t(`break.${k}`))}</button>`).join("")}</div>
    ${state.refused ? `<p class="alert" id="refused">${icon("x")}<span>${esc(t(`err.${state.refused}` as MessageKey))} ${ltr(`(${state.refused})`)}</span></p>` : ""}</section>`;
}

/** A tax year that crosses January is written with both years. */
const yearName = (y: number) => (ws().pack.taxYearStart.month === 1 ? String(y) : `${y}/${String(y + 1).slice(2)}`);
/** Share of a whole as a CSS percentage. Only for drawing: no amount is taken from it. */
const share = (part: bigint, whole: bigint) => (whole <= 0n || part <= 0n ? 0 : Number((part * 10_000n) / whole) / 100);

function setAsideView(): string {
  const w = ws(), s = w.setAside(), pack = w.pack;
  const parts = [
    ...s.buckets.map((b, i) => ({ cls: `tax${i}`, label: t(b.labelKey as MessageKey), m: b.amount })),
    { cls: "yours", label: t("set.yours"), m: s.yours },
    { cls: "spent", label: t("set.expenses"), m: s.expenses },
  ];
  const used = w.ledger.effective.length;
  return `
  <div class="head"><h1>${t("set.title", { amount: amount(s.total) })}</h1><p>${t("set.sub", { year: ltr(yearName(w.taxYear)), n: used })}</p></div>
  <section class="slip" aria-label="${esc(t("set.receipts"))}">
    <p class="slip-top"><span>${esc(t("set.receipts"))}</span><strong>${amount(s.receipts)}</strong></p>
    <div class="strip" aria-hidden="true">${parts.map((p) => `<span class="${p.cls}" style="flex-basis:${share(p.m.minor, s.receipts.minor)}%"></span>`).join("")}</div>
    <dl class="stubs">${parts.map((p) => `<div class="${p.cls}"><dt>${esc(p.label)}</dt><dd>${amount(p.m)}</dd></div>`).join("")}</dl>
  </section>
  <section class="work"><div><h2>${esc(t("set.how"))}</h2><p class="mode warnmode">${esc(t("set.rates"))}</p></div>
    ${s.buckets.map((b) => `<div class="bucket"><h3>${esc(t(b.labelKey as MessageKey))} <span>${amount(b.amount)}</span></h3><table><tbody>${b.bands.map((x) => `<tr><td>${x.to ? t("set.band", { from: amount(x.from), to: amount(x.to) }) : t("set.bandtop", { from: amount(x.from) })}</td><td class="n">${amount(x.inBand)}</td><td class="n">${ltr(`${x.basisPoints / 100n}%`)}</td></tr>`).join("")}</tbody></table></div>`).join("")}
    <p>${t("set.exact", { amount: amount(s.total) })}</p>
  </section>
  <section class="sources"><h2>${esc(t("set.sources"))}</h2><p class="soft">${t("set.pack", { id: ltr(pack.id), version: ltr(pack.version) })}</p>
    <div class="cols"><ul>${pack.citations.map((c) => `<li><a href="${esc(c.url)}" target="_blank" rel="noopener">${data(c.title)}${icon("external-link")}</a><br>${data(c.publisher)}. ${note(c.supports)} ${t("set.checked", { date: day(c.checkedOn) })}</li>`).join("")}</ul>
    <div><h3>${icon("triangle-alert")}${esc(t("set.unconfirmed"))}</h3><ul class="dashes">${pack.notConfirmed.map((x) => `<li>${note(x)}</li>`).join("")}</ul></div></div>
  </section>`;
}

function ledgerView(): string {
  const w = ws(), home = w.pack.homeCurrency;
  const replaced = new Set(w.ledger.history.map((e) => e.correctsEntryId).filter(Boolean));
  const rows = [...w.ledger.history].sort((a, b) => b.date.localeCompare(a.date) || b.entryId.localeCompare(a.entryId));
  return `
  <div class="head"><h1>${esc(t("ledger.title"))}</h1><p>${esc(t("ledger.sub"))}</p></div>
  <ul class="ledger"><li class="cols-head" aria-hidden="true"><span>${esc(t("ledger.date"))}</span><span>${esc(t("ledger.description"))}</span><span class="n">${esc(t("ledger.amount"))}</span><span class="n">${esc(t("ledger.rate"))}</span><span class="n">${t("ledger.home", { currency: ltr(home) })}</span><span></span></li>
  ${rows.map((e) => entryView(e, replaced.has(e.entryId))).join("")}</ul>`;
}

function entryView(e: LockedEntry, old: boolean): string {
  const same = e.fx.source === "IDENTITY", helper = ws().readBy.get(e.entryId), fixing = state.correcting === e.entryId;
  const out = e.direction === "out";
  const signed = (m: Money) => (out ? money(-m.minor, m.currency) : m);
  const row = (k: MessageKey, v: string) => `<div><dt>${esc(t(k))}</dt><dd>${v}</dd></div>`;
  return `<li class="entry ${old ? "old" : ""}"><details data-fold="${e.entryId}" ${state.open.has(e.entryId) ? "open" : ""}>
    <summary><span class="date">${day(e.date)}</span><span class="desc">${data(e.description)}${old ? `<small>${esc(t("ledger.replaced"))}</small>` : e.correctsEntryId ? `<small>${esc(t("ledger.correction"))}</small>` : ""}</span>
      <span class="n orig">${same ? "" : amount(signed(e.amount))}</span><span class="n rate">${same ? "" : ltr(rateToString(e.fx))}</span><span class="n home">${amount(signed(e.home))}</span>${icon("chevron-right", "chev flip")}</summary>
    <div class="body"><dl class="trail">
      ${row("ledger.source", esc(t(same ? "ledger.source.identity" : "ledger.source.sample")))}
      ${same ? "" : row("ledger.asof", day(e.fx.asOf))}
      ${row("ledger.captured", ltr(e.fx.capturedAt.replace("T", " ").slice(0, 16) + " UTC"))}
      ${row("ledger.confirmed", t("ledger.person", { date: day(e.confirmedAt) }))}
      ${row("ledger.assist", helper ? ltr(helper) : esc(t("ledger.assist.none")))}</dl>
      ${code(arithmetic(e))}
      ${old ? "" : fixing ? `<div class="fix"><label for="fix-${e.entryId}">${t("ledger.newamount", { currency: ltr(e.amount.currency) })}</label><input id="fix-${e.entryId}" dir="ltr" inputmode="decimal" autocomplete="off" ${state.correctError ? 'aria-invalid="true"' : ""}>
        ${state.correctError ? `<small class="bad">${esc(t(`err.${state.correctError}` as MessageKey))}</small>` : ""}
        <div class="acts"><button id="fs-${e.entryId}" class="main" data-act="save-fix" data-v="${e.entryId}">${esc(t("ledger.save"))}</button><button id="fc-${e.entryId}" class="quiet" data-act="cancel-fix">${esc(t("ledger.cancel"))}</button></div></div>`
      : `<button id="fx-${e.entryId}" class="plainbtn" data-act="fix" data-v="${e.entryId}">${esc(t("ledger.correct"))}</button>`}</div></details></li>`;
}

function calendarView(): string {
  const pack = ws().pack;
  const left = (d: Deadline) => Math.round((Date.parse(d.date) - Date.parse(DEMO_TODAY)) / 86_400_000);
  const days = (n: number) => (n === 0 ? t("cal.today") : t(`cal.days.${plural(locale(), n)}`, { n }));
  const part = (date: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale().tag, { timeZone: "UTC", ...o }).format(new Date(`${date}T00:00:00Z`));
  return `
  <div class="head"><h1>${esc(t("cal.title"))}</h1><p>${t("cal.sub", { date: day(DEMO_TODAY, "full") })}</p></div>
  <ol class="dates">${upcomingDeadlines(pack, DEMO_TODAY).map((d) => {
    const c = pack.citations[d.rule.citation]!, noted = pack.country === "EG";
    const next = reminderTimes(d, pack).filter((r) => r.at > DEMO_NOW);
    return `<li><time datetime="${d.date}"><b>${esc(part(d.date, { day: "numeric" }))}</b><span>${esc(part(d.date, { month: "long" }))}<br>${esc(part(d.date, { year: "numeric" }))}</span></time>
      <div><h2>${esc(t(d.rule.labelKey as MessageKey))}</h2><p class="when">${esc(days(left(d)))}${noted ? ` <span class="mode warnmode">${esc(t("cal.unconfirmed"))}</span>` : ""}</p>
        <p class="applies">${note(d.rule.appliesWhen)}</p>
        ${d.movedFrom ? `<p class="soft">${t("cal.moved", { date: day(d.movedFrom) })}</p>` : ""}
        <p class="soft">${t("cal.year", { year: ltr(yearName(d.taxYear)) })}. ${esc(t("cal.source"))}: <a href="${esc(c.url)}" target="_blank" rel="noopener">${data(c.publisher)}${icon("external-link")}</a></p></div>
      <div class="remind"><p>${esc(t("cal.remind"))}</p><ul>${next.map((r) => `<li>${esc(formatDate(locale(), addDays(d.date, -r.days)))}</li>`).join("")}</ul></div></li>`;
  }).join("")}</ol><p class="soft">${esc(t("cal.remind.note"))}</p>`;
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

const app = document.getElementById("app")!;
const say = (text: string) => { document.getElementById("say")!.textContent = text; };

function render(): void {
  const active = document.activeElement?.id;
  document.documentElement.lang = state.lang;
  document.documentElement.dir = locale().dir;
  const views: Record<View, () => string> = { documents: documentsView, setaside: setAsideView, ledger: ledgerView, calendar: calendarView, evals: evalsView };
  app.innerHTML = shell(views[state.view]());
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
function openView(v: View): void {
  state.view = v; state.refused = null; state.correcting = null;
  render();
  window.scrollTo(0, 0);
}

const ACTIONS: Record<string, (value: string) => void | Promise<void>> = {
  async country(v) {
    state.country = v as CountryCode; state.lang = DEFAULT_LANG[state.country]; state.editingText = null; state.refused = null; state.correcting = null; state.listOpen = false;
    await ensureFirst();
  },
  lang(v) { state.lang = v as Lang; },
  list() { state.listOpen = true; },
  doc(v) { state.doc[state.country] = v; state.listOpen = false; state.editingText = null; state.refused = null; },
  async read() { await read(currentDoc()); say(t("docs.waiting")); },
  confirm(v) {
    const line = currentReading().lines[Number(v)]!;
    ws().confirm(line);
    say(line.error ? t(`err.${line.error}` as MessageKey) : t("trace.human"));
  },
  unconfirm(v) { currentReading().lines[Number(v)]!.confirmed = null; },
  lock(v) { ws().lock(currentReading().lines[Number(v)]!); say(t("act.locked")); },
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
  await ACTIONS[act]!(b.dataset.v ?? "");
  render();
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
  // Eastern digits typed on an Arabic keyboard mean the same number.
  const value = field === ("description" as string) ? el.value : el.value.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace("٫", ".");
  line.draft = { ...line.draft, [field]: value === "" && field !== ("description" as string) ? null : value };
  el.closest(".f")!.classList.toggle("mine", line.draft[field] !== line.proposed[field] && value !== "");
  if (field !== "date" || isIsoDate(value)) el.closest(".f")!.classList.toggle("need", value === "" && field !== ("description" as string));
});
app.addEventListener("toggle", (event) => {
  const d = event.target as HTMLDetailsElement;
  if (!d.dataset?.fold) return;
  if (d.open) state.open.add(d.dataset.fold); else state.open.delete(d.dataset.fold);
}, true);

function route(): void {
  const wanted = location.hash.slice(1) as View;
  openView(VIEWS.includes(wanted) ? wanted : "documents");
}
window.addEventListener("hashchange", route);

/** The first page of each country is already read, so the demo opens in the middle of the work. */
async function ensureFirst(): Promise<void> {
  const first = byId.get(DOCUMENTS[state.country][0]!.id)!;
  if (!ws().readings.has(first.id)) await read(first);
}
async function start(kept?: { country?: CountryCode; lang?: Lang }): Promise<void> {
  if (kept?.country && COUNTRIES.includes(kept.country)) state.country = kept.country;
  state.lang = kept?.lang === "en" || kept?.lang === "ar" ? kept.lang : DEFAULT_LANG[state.country];
  await ensureFirst();
  route();
}
declare global { interface Window { claude?: { hot?: { ready?: (f: (d: unknown) => void) => void; snapshot?: (f: () => unknown) => void; data?: unknown } } } }
const hot = window.claude?.hot;
if (hot?.ready) hot.ready((d) => void start((d ?? {}) as never)); else void start((hot?.data ?? {}) as never);
