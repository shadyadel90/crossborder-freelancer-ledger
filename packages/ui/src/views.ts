import { type TraceStep, microUsdToText } from "@ledger/ai";
import { CURRENCIES, type Currency, DISCLAIMER, type LockedEntry, type Money, addDays, exponentOf, isIsoDate, money, rateToString, toDecimal } from "@ledger/domain";
import type { DeadlineOut, Rules, SetAsideOut, Words } from "@ledger/domain/rules/browser";
import { type MessageKey, formatAmount, formatDate, plural } from "@ledger/i18n";
import { type Host, createKit, esc, share } from "./kit.ts";
import type { DatesModel, EntryModel, FigureModel, Income, LineModel, RateDraft, ReadingModel, RuleNotes, WaitingModel } from "./models.ts";

const FIELD_ERROR: Record<string, string> = { BAD_DATE: "date", FUTURE_DATE: "date", BAD_CURRENCY: "currency", NO_SAMPLE: "currency", BAD_AMOUNT: "amount", BAD_DIRECTION: "direction" };
const RATE_ERROR: Record<string, string> = { BAD_RATE: "rate", RATE_SOURCE: "source", BAD_RATE_DATE: "asOf", RATE_REASON: "reason" };

/** The line a page opens on: the one asked for, or the first that is not in the ledger yet. */
export const lineToShow = (lines: readonly { locked: boolean }[], at?: number | null) => at ?? Math.max(0, lines.findIndex((l) => !l.locked));

/** The screens. Each one is a function from a model to markup, and buttons only carry a name for the page to act on. */
export function createViews(host: Host) {
  const kit = createKit(host), { t, icon, amount, copied, grand, day, data, note, ltr, part, list, fold, code } = kit;
  const comma = () => (host.lang() === "ar" ? "،" : ",");
  const signed = (m: Money, direction: "in" | "out") => (direction === "out" ? money(-m.minor, m.currency) : m);
  /** A tax year that crosses January is written with both years. */
  const yearName = (pack: Pick<Rules, "taxYearStart">, y: number) => (pack.taxYearStart.month === 1 ? String(y) : `${y}/${String(y + 1).slice(2)}`);
  /** Text that a rule file has in both languages. */
  const words = (w: Words) => data(w[host.lang()]);
  const percent = (basisPoints: number) => ltr(`${basisPoints / 100}%`);
  const daysLeft = (d: { date: string }, today: string) => {
    const n = Math.round((Date.parse(d.date) - Date.parse(today)) / 86_400_000);
    return n === 0 ? t("cal.today") : t(`cal.days.${plural(host.locale(), n)}`, { n });
  };

  const langPick = () => `<div class="pick lang" role="group" aria-label="${esc(t("lang.pick"))}">
    <button id="l-en" data-act="lang" data-v="en" lang="en" aria-pressed="${host.lang() === "en"}"><span class="long">English</span><span class="tight">EN</span></button>
    <button id="l-ar" data-act="lang" data-v="ar" lang="ar" aria-pressed="${host.lang() === "ar"}"><span class="long">العربية</span><span class="tight">ع</span></button>
  </div>`;
  /** The disclaimer in the exact words it was given, on every screen. Arabic adds a translation above it. */
  const notice = (second: MessageKey = "app.sample") => `<aside class="notice">
    ${host.lang() === "ar" ? `<p class="legal">تقديرات فقط. ليست استشارة ضريبية أو قانونية أو محاسبية مرخّصة. تلزم مراجعة كل حزمة قواعد مع محاسب مرخّص في بلدك.</p>` : ""}
    <p class="${host.lang() === "ar" ? "" : "legal"}" lang="en" dir="ltr">${esc(DISCLAIMER)}</p>
    <p class="soft">${esc(t(second))}</p>
  </aside>`;
  /** One line until a person opens it. The page is drawn again after each act, and it stays open. */
  const drawer = (id: string, title: string, body: string, tag = "") => `<details class="drawer" data-fold="${id}" ${host.open.has(id) ? "open" : ""}><summary><span><h2>${esc(title)}</h2>${tag ? `<small>${esc(tag)}</small>` : ""}</span>${icon("chevron-right", "chev flip")}</summary><div class="drawn">${body}</div></details>`;
  interface Place { view: string; label: MessageKey; icon: string }
  const go = (v: Place, current: string, cls = "") => `<a id="n-${v.view}" ${cls} href="#${v.view}" ${v.view === current ? 'aria-current="page"' : ""}>${icon(v.icon)}<span>${esc(t(v.label))}</span></a>`;
  /** Three places and no more: words at the top of a computer, icons under the thumb on a phone. */
  const nav = (items: readonly Place[], current: string) => `<nav class="nav" aria-label="${esc(t("app.name"))}">${items.map((v) => go(v, current)).join("")}</nav>`;
  /** The name on one side, what is seldom needed on the other. */
  const top = (home: string, name: string, more: string) => `<header class="top"><a class="brand" id="brand" href="#${home}">${esc(name)}</a>${more}${langPick()}</header>`;
  const side = (v: Place, current: string) => go(v, current, 'class="corner"');
  /** The way out of a screen that is not in the bar. */
  const back = (to: string, label: MessageKey) => `<a id="up" class="back" href="#${to}">${icon("arrow-left", "flip")}<span>${esc(t(label))}</span></a>`;
  /** A plain page of lines, drawn. With `reading`, a line moves down it while the server works. */
  const leaf = (reading = false) => `<div class="leaf ${reading ? "reading" : ""}" aria-hidden="true">${[50, 38, 27, 50, 38, 27].map((w) => `<span><i style="width:${w}%"></i><i></i></span>`).join("")}</div>`;
  const readingNow = (label?: string) => `<div class="state alone" aria-busy="true">${leaf(true)}<h1>${esc(label ?? t("reading.title"))}</h1><p class="soft">${esc(t("reading.why"))}</p></div>`;
  /** Rows of a card: what it is on one side, its value on the other. */
  const facts = (rows: readonly (readonly [string, string])[]) => `<dl class="tile facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>`;

  /** The page's own state in a list of pages. `lines` is null before the first reading. */
  function pageStatus(lines: number | null, done: number): { key: MessageKey; cls: string } {
    if (lines === null) return { key: "docs.toread", cls: "todo" };
    if (lines === 0) return { key: "docs.nothing", cls: "warn" };
    return done >= lines ? { key: "docs.locked", cls: "done" } : { key: "docs.waiting", cls: "wait" };
  }

  /** One line at a time, so there is one thing to look at and one thing to answer. */
  function readingView(r: ReadingModel): string {
    if (!r.lines.length) return `<p class="alert">${icon("triangle-alert")}${esc(t("fields.none"))}</p>`;
    if (r.at == null && r.lines.every((l) => l.locked)) return savedView(r.lines.filter((l) => !l.repeats).length, r.total);
    const n = r.lines.length, i = Math.min(lineToShow(r.lines, r.at), n - 1), l = r.lines[i]!;
    const step = (id: string, to: number, label: MessageKey, name: string) => `<button id="ln-${id}" class="step" data-act="line" data-v="${to}" aria-label="${esc(t(label))}" ${to < 0 || to >= n ? "disabled" : ""}>${icon(name, "flip")}</button>`;
    return `
    ${r.flags.length ? `<p class="alert">${icon("triangle-alert")}${esc(t("fields.flag"))}</p>` : ""}
    <div class="which"><h2>${esc(t("line.of", { n: i + 1, all: n }))}</h2>${n > 1 ? `<span class="steps-of">${step("back", i - 1, "line.previous", "arrow-left")}${step("next", i + 1, "line.next", "arrow-right")}</span>` : ""}</div>
    <ol class="lines" start="${i + 1}">${lineView(l)}</ol>
    ${l.locked && r.lines.some((x) => !x.locked) ? `<div class="acts"><button id="ln-on" class="main" data-act="line" data-v="${r.lines.findIndex((x) => !x.locked)}">${esc(t("line.go"))}</button></div>` : ""}`;
  }
  /** Every line of the page is in the ledger: what that changed, and the way on. */
  const savedView = (n: number, total?: Money | null) => `<div class="saved"><span class="tick">${icon("check")}</span><h2>${esc(n ? t(n === 1 ? "saved.one" : "saved.other", { n }) : t("line.repeat"))}</h2>
    ${total ? `<div><p class="lab">${esc(t("saved.total"))}</p><p class="big">${grand(amount(total))}</p></div>` : ""}</div>
    <div class="acts"><a id="done" class="main" href="#overview">${esc(t("saved.done"))}</a><a id="to-ledger" class="quiet" href="#ledger">${esc(t("saved.ledger"))}</a></div>`;

  /** What the line says: a question, the figure, and a card with who and when. */
  const said = (ask: MessageKey, amountHtml: string, rows: readonly (readonly [string, string])[]) => `<p class="lab">${esc(t(ask))}</p><p class="big">${grand(amountHtml)}</p>${facts(rows)}`;
  const whoWhen = (what: string, direction: "in" | "out", date: string) => [[esc(t(direction === "in" ? "line.from.in" : "line.from.out")), data(what)], [esc(t("field.date")), day(date, "full")]] as const;
  function lineView(l: LineModel): string {
    const { key, index: i, draft: f } = l;
    const asked = host.question?.(l);
    if (asked) return asked;
    if (l.checked) {
      const c = l.checked, land = l.landing, same = land?.fx.source === "IDENTITY", read = [[esc(t("line.read")), amount(signed(c.amount, c.direction))]] as const;
      return `<li class="line ink">
      ${land ? `<div class="lands"><p class="lab">${esc(t(l.locked ? "line.home" : "home.preview"))}</p><strong class="big">${grand(amount(signed(land.home, c.direction)))}</strong></div>
        ${facts([...whoWhen(c.description, c.direction, c.date), ...(same ? [] : read), ...(same ? [] : [[esc(t("line.rate.row")), ltr(`1 ${land.fx.base} = ${rateToString(land.fx)} ${land.fx.quote}`)] as const])])}
        <p class="soft">${same ? esc(t("line.same")) : rateFrom(land.fx)}${land.effect ? `<br>${t("line.effect", { amount: amount(land.effect, true) })}` : ""}</p>`
        : said("line.ask", amount(signed(c.amount, c.direction)), whoWhen(c.description, c.direction, c.date))}
      ${l.rate ? rateForm(l.rate, key, i) : ""}
      ${!land ? "" : l.locked ? `<p class="stamp">${icon("lock")}${esc(t(l.repeats ? "line.repeat" : "act.locked"))}</p>` : `<div class="acts"><button id="k-${key}" class="main" data-act="lock" data-v="${i}">${esc(t(l.fixes ? "ledger.save" : "act.lock"))}</button><button id="u-${key}" class="quiet" data-act="unconfirm" data-v="${i}">${esc(t("act.edit"))}</button></div>`}
      ${l.error && !RATE_ERROR[l.error] ? `<p class="alert">${icon("x")}${esc(kit.problem(l.error))}</p>` : ""}
    </li>`;
    }
    // One thing the page does not settle: only that is asked. Every field at once is for a person who chose to edit, or a refusal with no field.
    const refused = l.error ? FIELD_ERROR[l.error] : undefined, blank = (["amount", "date", "currency", "direction"] as const).find((k) => !f[k]);
    const missing = refused ?? blank ?? (f.date && !isIsoDate(f.date) ? "date" : undefined);
    if (l.editing || (l.error && !refused)) return `<li class="line">${fieldsForm(l)}</li>`;
    if (missing) return `<li class="line asked">${askOne(l, missing as Asked)}</li>`;
    return `<li class="line">${said("line.ask", copied(f.amount!, f.currency!, f.direction === "out"), whoWhen(f.description, f.direction!, f.date!))}
      <div class="acts"><button id="ok-${key}" class="main" data-act="confirm" data-v="${i}">${esc(t("act.right"))}</button><button id="ed-${key}" class="quiet" data-act="edit-line" data-v="${i}">${esc(t("act.correct"))}</button></div></li>`;
  }
  /** One question on the screen, with what is already known above it. A guess is never offered. */
  function askOne(l: LineModel, name: Asked): string {
    const { key, index: i, draft: f } = l;
    const known = [
      ...(f.description ? [[esc(t(f.direction === "out" ? "line.from.out" : "line.from.in")), data(f.description)] as const] : []),
      ...(name !== "date" && f.date && isIsoDate(f.date) ? [[esc(t("field.date")), day(f.date, "full")] as const] : []),
      ...(name !== "amount" && f.amount ? [[esc(t("field.amount")), f.currency && name !== "currency" ? copied(f.amount, f.currency, f.direction === "out") : ltr(f.amount)] as const] : [])];
    return `<div class="head"><h2 id="q-${key}">${esc(t(`ask.${name}`))}</h2>${f[name] === null ? `<p>${esc(t("ask.why"))}</p>` : ""}</div>${known.length ? facts(known) : ""}${control(l, name, "ask")}
      <div class="acts"><button id="ok-${key}" class="main" data-act="confirm" data-v="${i}">${esc(t("ask.go"))}</button><button id="ed-${key}" class="quiet" data-act="edit-line" data-v="${i}">${esc(t("act.correct"))}</button></div>`;
  }
  const rateFrom = (fx: { isSample: boolean; source: string; asOf: string }) => (fx.isSample ? t("line.sample", { date: day(fx.asOf) }) : t("line.from", { source: data(fx.source), date: day(fx.asOf) }));

  /** Home first, then the ones already in the ledger, then every other by its code. */
  const currencies = () => [...new Set<Currency>([...(host.currencies?.() ?? []), ...CURRENCIES])];
  type Asked = "date" | "direction" | "amount" | "currency";
  /** One field with its label, and why it was refused or left blank. When it is the only question, the question already says it is blank. */
  function control(l: LineModel, name: Asked | "description", act: string): string {
    const f = l.draft, { key, index: i } = l, asks = act !== "confirm-hand";
    const blank = f[name] === null, bad = l.error !== null && FIELD_ERROR[l.error] === name;
    const text = bad ? kit.problem(l.error!) : blank && act === "confirm" ? t(`blank.${name}` as MessageKey) : "";
    const attrs = `id="${name}-${key}" data-field="${name}" data-v="${i}" ${text ? `aria-describedby="h-${name}-${key}"` : ""} ${bad ? 'aria-invalid="true"' : ""}`;
    const inputs: Record<Asked | "description", () => string> = {
      date: () => `<input ${attrs} dir="ltr" inputmode="numeric" autocomplete="off" placeholder="YYYY-MM-DD" value="${esc(f.date ?? "")}">`,
      direction: () => `<select ${attrs}>${f.direction === null ? `<option value="">${esc(t("field.choose"))}</option>` : ""}<option value="in" ${f.direction === "in" ? "selected" : ""}>${esc(t("field.in"))}</option><option value="out" ${f.direction === "out" ? "selected" : ""}>${esc(t("field.out"))}</option></select>`,
      amount: () => `<input ${attrs} dir="ltr" inputmode="decimal" autocomplete="off" value="${esc(f.amount ?? "")}">`,
      currency: () => `<select ${attrs} dir="ltr">${f.currency === null ? `<option value="">${esc(t("field.choose"))}</option>` : ""}${currencies().map((c) => `<option ${c === f.currency ? "selected" : ""}>${c}</option>`).join("")}</select>`,
      description: () => `<input ${attrs} dir="auto" autocomplete="off" value="${esc(f.description)}">`,
    };
    return `<div class="f f-${name} ${bad || (blank && asks) ? "need" : f[name] !== l.proposed[name] || !asks ? "mine" : ""}"><label for="${name}-${key}">${esc(t(`field.${name}`))}</label>${inputs[name]()}${text ? `<small id="h-${name}-${key}">${esc(text)}</small>` : ""}</div>`;
  }
  /** Every field of an entry, as copied by the reader or as typed. `act` names what the button does. */
  function fieldsForm(l: LineModel, act = "confirm"): string {
    return `<div class="grid">${(["amount", "currency", "date", "direction", "description"] as const).map((n) => control(l, n, act)).join("")}
    ${l.error && !FIELD_ERROR[l.error] ? `<p class="alert wide" role="alert">${icon("x")}${esc(kit.problem(l.error))}</p>` : ""}
    <div class="acts"><button id="ok-${l.key}" class="main" data-act="${act}" data-v="${l.index}">${esc(t("act.confirm"))}</button></div></div>`;
  }

  function rateForm(r: RateDraft, key: string, i: number): string {
    const field = (name: "rate" | "source" | "asOf" | "reason", label: string, attrs: string, hint = "") => {
      const bad = r.error !== null && RATE_ERROR[r.error] === name, text = bad ? kit.problem(r.error!) : hint;
      return `<div class="f mine f-${name} ${bad ? "need" : ""}"><label for="${name}-${key}">${label}</label><input id="${name}-${key}" data-rate="${name}" data-v="${i}" value="${esc(r[name] ?? "")}" autocomplete="off" ${text ? `aria-describedby="h-${name}-${key}"` : ""} ${bad ? 'aria-invalid="true"' : ""} ${attrs}>${text ? `<small id="h-${name}-${key}">${esc(text)}</small>` : ""}</div>`;
    };
    return `<div class="rate-form">${host.offer?.(i) ?? ""}
      ${field("rate", t("rate.rate", { base: ltr(r.base), quote: ltr(r.quote) }), 'dir="ltr" inputmode="decimal"')}
      ${field("source", esc(t("rate.source")), `dir="auto" maxlength="80" placeholder="${esc(t("rate.source.hint"))}"`)}
      ${field("asOf", esc(t("rate.asof")), 'dir="ltr" inputmode="numeric" placeholder="YYYY-MM-DD"')}
      ${r.reason === null ? "" : field("reason", esc(t("rate.reason")), 'dir="auto" maxlength="200"', t("rate.reason.hint"))}
      <div class="acts"><button id="rt-${key}" class="main" data-act="rate" data-v="${i}">${esc(t("rate.use"))}</button><button id="u-${key}" class="quiet" data-act="unconfirm" data-v="${i}">${esc(t("act.edit"))}</button></div></div>`;
  }

  /** `extra` goes under the raw text. `steps` go at the end, after the reader has stopped. */
  function traceSteps(r: ReadingModel, extra: string, spent: string): string[] {
    const flagged = new Map(r.flags.map((f) => [f.line, f.rule])), lines = r.text.replace("\uFEFF", "").split(/\r?\n/);
    const raw = `
    <ol class="rawtext" dir="ltr" tabindex="0" aria-label="${esc(t("trace.raw"))}">${lines.map((l, i) => `<li class="${flagged.has(i) ? "flag" : ""}"><i>${i}</i><span dir="auto">${esc(l) || "&nbsp;"}</span></li>`).join("")}</ol>
    ${extra}`;
    const out = [fold("trace-raw", "ok", t("trace.raw"), esc(t("trace.raw.sum", { chars: r.text.length, lines: lines.length })), raw)];
    r.trace.forEach((s, i) => { const x = traceStep(s, `trace-${s.stage}-${i}`, spent); if (x) out.push(x); });
    return out;
  }
  function traceStep(s: TraceStep, id: string, spent: string): string | null {
    const d = (s.detail ?? {}) as Record<string, any>;
    const pretty = (x: string) => { try { return JSON.stringify(JSON.parse(x), null, 2); } catch { return x; } };
    switch (s.stage) {
      case "injection": return s.status === "ok" ? fold(id, "ok", t("trace.injection"), esc(t("trace.injection.ok")), "")
        : fold(id, "warn", t("trace.injection"), esc(t("trace.injection.warn", { n: new Set(d.flags.map((f: any) => f.line)).size })), `<ul class="plain">${d.flags.map((f: any) => `<li>${ltr(f.rule)} ${data(f.text)}</li>`).join("")}</ul>`);
      case "cache": return fold(id, "ok", t("trace.cache"), esc(t(d.key && s.summary.startsWith("Same") ? "trace.cache.hit" : "trace.cache.miss")), code(`key ${d.key}...`));
      case "quota": return fold(id, "fail", t("trace.quota"), esc(t("trace.quota.fail")), "");
      case "provider": return s.status === "ok"
        ? fold(id, "ok", t("trace.provider"), t("trace.provider.sum", { name: ltr(String(d.provider ?? "offline-mock")), in: d.inputTokens, out: d.outputTokens }), code(pretty(d.reply)))
        : fold(id, "fail", t("trace.provider"), esc(t("trace.provider.fail", { name: String(d.provider ?? "offline-mock") })), code(String(d.message ?? "")));
      case "validation": return s.status === "ok" ? fold(id, "ok", t("trace.validation"), esc(t("trace.validation.ok")), "")
        : fold(id, "warn", t("trace.validation"), esc(t("trace.validation.fail", { n: d.errors.length })), list(d.errors));
      case "repair": return fold(id, s.status, t("trace.repair"), esc(t(s.status === "ok" ? "trace.repair.ok" : "trace.repair.fail")), d.errors ? list(d.errors) : "");
      case "grounding": return s.status === "ok" ? fold(id, "ok", t("trace.grounding"), esc(t("trace.grounding.ok")), "")
        : fold(id, "warn", t("trace.grounding"), esc(t("trace.grounding.warn", { n: d.blanked.length })), list(d.blanked));
      case "cost": return fold(id, "ok", t("trace.cost"), t("trace.cost.sum", { micro: ltr(d.microUsd), usd: ltr(microUsdToText(BigInt(d.microUsd))) }), spent);
      default: return null;
    }
  }
  /** The conversion as the engine does it: whole numbers, one rounding at the end. */
  function arithmetic(e: Pick<LockedEntry, "entryId" | "amount" | "home" | "fx">): string {
    const { fx } = e;
    if (fx.source === "IDENTITY") return `${toDecimal(e.home)} ${e.home.currency}\n${e.entryId}`;
    const up = exponentOf(fx.quote), down = exponentOf(fx.base) + fx.rateScale;
    return `${toDecimal(e.amount)} ${e.amount.currency} x ${rateToString(fx)} = ${toDecimal(e.home)} ${e.home.currency}\n${e.amount.minor} x ${fx.rateDigits} x 10^${up} / 10^${down} = ${e.home.minor}, rounded once\n${e.entryId}`;
  }

  /** The one large figure. Without a tax figure it is the income, and one quiet line says how to get one. */
  function aside(f: FigureModel, link = true): string {
    const a = f.answer, year = ltr(yearName(a, a.taxYear)), figure = (label: string, m: Money) => `<h1><span class="lab">${label}</span><span class="figure">${grand(amount(m))}</span></h1>`;
    if (f.total) return `${figure(esc(t("over.aside")), f.total)}<p class="soft">${t("over.of", { amount: amount(f.receipts), year })}</p>${a.own === null ? "" : `<p class="soft own">${t("tax.own.on", { percent: percent(a.own) })}</p>`}`;
    const why = a.why === "CHOOSE" ? (["tax.which", "tax.which.go"] as const) : a.why === "CLOSED" ? (["tax.closed", "tax.closed.go"] as const) : (["tax.none", "tax.none.go"] as const);
    return `${figure(t("tax.received", { year }), f.receipts)}<p class="soft none">${esc(t(why[0]))}${link ? ` <a href="#setaside">${esc(t(why[1]))}</a>` : ""}</p>`;
  }
  /** How sure the figure is, and what it does not say by itself. */
  function levelLines(f: FigureModel): string {
    const a = f.answer, lines = [a.level === "official" && a.readOn ? t("level.official", { date: day(a.readOn, "full") }) : a.level === "estimate" ? esc(t("level.estimate")) : ""];
    if (a.own !== null || !f.total) lines[0] = "";
    if (a.borrowed !== null && a.own === null) lines.push(t("tax.borrowed", { year: ltr(yearName(a, a.borrowed)), asked: ltr(yearName(a, a.taxYear)) }));
    if (a.level === "basic") lines.push(esc(t("tax.grouping")));
    if (a.was) lines.push(f.was ? t("tax.was", { amount: amount(f.was) }) : esc(t("tax.was.gone")));
    return lines.filter(Boolean).map((x) => `<p class="soft level">${x}</p>`).join("");
  }
  /** The ways of counting a country has, and the person's own percentage. Only the owner gets this. */
  function choiceView(a: SetAsideOut, error: string | null): string {
    const ways = a.schemes.length > 1 ? a.schemes.map((s) => `<div class="way"><h3>${words(s.name)}</h3>${s.when ? `<p class="soft">${words(s.when)}</p>` : ""}${s.id === a.scheme ? `<p class="checked">${icon("check")}<span>${esc(t("tax.inuse"))}</span></p>` : `<button id="way-${esc(s.id)}" class="plainbtn" data-act="scheme" data-v="${esc(s.id)}">${esc(t("tax.use"))}</button>`}</div>`).join("") : "";
    return `${ways}<div class="way"><div class="f ${error ? "need" : ""}"><label for="percent">${esc(t("tax.own"))} (%)</label><input id="percent" data-form="percent" dir="ltr" inputmode="decimal" autocomplete="off" maxlength="6" value="${a.own === null ? "" : a.own / 100}" aria-describedby="h-percent" ${error ? 'aria-invalid="true"' : ""}><small id="h-percent">${esc(error ? kit.problem(error) : t("tax.own.hint"))}</small></div>
      <div class="acts"><button id="own-use" class="plainbtn" data-act="own">${esc(t("tax.own.go"))}</button>${a.own === null ? "" : `<button id="own-off" class="quiet" data-act="own-off">${esc(t("tax.own.off"))}</button>`}</div></div>`;
  }
  /** `choice` is null for a person who may only look. Without a figure the choice stands in plain view, because it is the one thing to do here. */
  function setAsideView({ figure: f, rules, choice, more = "", signed }: { figure: FigureModel; rules: RuleNotes; choice: { error: string | null } | null; /** What only the web app has: suggestions and the way to an accountant. */ more?: string; /** Who signed these rules, in place of the line that nobody did. */ signed?: string }): string {
    const a = f.answer, year = yearName(a, a.taxYear);
    const parts = [...(f.total ? [...f.buckets.map((b) => [words(b.name), amount(b.amount)] as const), [esc(t("set.yours")), amount(f.yours)] as const] : []), [esc(t("set.expenses")), amount(f.expenses)] as const, ...(f.total ? [] : [[esc(t("set.profit")), amount(f.profit)] as const])];
    const choose = choice && `<div class="ways">${choiceView(a, choice.error)}</div>`;
    return `${back("overview", "nav.overview")}
  <section class="slip">${aside(f, false)}
    ${facts(parts)}${levelLines(f)}</section>
  ${!choose ? "" : f.total ? drawer("choose", t("tax.choose"), choose, a.own === null ? a.schemes.length > 1 ? a.schemes.find((s) => s.id === a.scheme)!.name[host.lang()] : "" : "") : `<section class="tile chosen">${choose}</section>`}
  ${f.total ? drawer("work", t("over.detail"), `<div class="work">${f.buckets.map((b) => `<div class="bucket"><h3>${words(b.name)} <span>${amount(b.amount)}</span></h3>${b.bands.length ? `<table><tbody>${b.bands.map((x) => `<tr><td>${x.to ? t("set.band", { from: amount(x.from), to: amount(x.to) }) : t("set.bandtop", { from: amount(x.from) })}</td><td class="n">${amount(x.inBand)}</td><td class="n">${percent(x.basisPoints)}</td></tr>`).join("")}</tbody></table>` : ""}</div>`).join("")}
    <p>${t("set.exact", { amount: amount(f.total) })} ${t("set.sub", { year: ltr(year), n: a.entries })}.</p></div>`) : ""}
  <section class="left-out"><h2>${esc(t("tax.missing"))}</h2><ul class="dashes">${a.notCounted.map((x) => `<li>${words(x)}</li>`).join("")}</ul></section>
  ${more}
  ${rules.sources.length ? drawer("sources", t("set.sources"), `<section class="sources"><p class="soft">${t("set.pack", { id: ltr(a.pack.id), version: ltr(a.pack.version) })}</p>
    <ul>${rules.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${data(s.title)}${icon("external-link")}</a><br>${data(s.publisher)}<br>${data(s.supports)}<br>${t("set.checked", { date: day(s.checkedOn) })}</li>`).join("")}</ul>
    ${rules.open.length ? `<h3>${esc(t("tax.open"))}</h3><ul class="dashes">${rules.open.map((x) => `<li>${words(x)}</li>`).join("")}</ul>` : ""}</section>`) : ""}
  ${rules.sources.length ? signed ?? `<p class="soft">${esc(t("tax.unchecked"))}</p>` : ""}`;
  }

  /** Neighbours of one month under one heading, in the order they came. */
  const byMonth = (rows: readonly EntryModel[]) => rows.reduce<[string, EntryModel[]][]>((all, e) => {
    const m = e.date.slice(0, 7), last = all.at(-1);
    if (last?.[0] === m) last[1].push(e); else all.push([m, [e]]);
    return all;
  }, []);
  const ledgerList = (home: string, rows: readonly EntryModel[], extra: (e: EntryModel) => string) => `
  <p class="soft unit">${t("ledger.home", { currency: ltr(home) })}</p>
  <div class="ledger">${byMonth(rows).map(([month, of]) => `<section><h2>${esc(part(`${month}-01`, { month: "long", year: "numeric" }))}</h2><ul class="tile">${of.map((e) => entryView(e, extra(e))).join("")}</ul></section>`).join("")}</div>`;

  const name = (person: string | null | undefined) => (person ? data(person) : esc(t("ledger.nobody")));
  function entryView(e: EntryModel, extra: string): string {
    const same = e.fx.source === "IDENTITY", old = e.replaced;
    const row = (k: MessageKey, v: string) => `<div><dt>${esc(t(k))}</dt><dd>${v}</dd></div>`;
    return `<li class="entry ${old ? "old" : ""}"><details name="entry" data-fold="${e.entryId}" ${host.open.has(e.entryId) ? "open" : ""}>
    <summary id="e-${e.entryId}"><span class="desc">${data(e.description)}<small class="date">${day(e.date)}</small>${old ? `<small>${esc(t(e.voided ? "ledger.removed" : "ledger.replaced"))}</small>` : e.correctsEntryId ? `<small>${esc(t("ledger.correction"))}</small>` : ""}${e.check && !old ? `<small class="${e.check.state}">${esc(t(e.check.state === "question" ? "ledger.question" : "ledger.checked"))}</small>` : ""}</span>
      <span class="n home">${amount(signed(e.home, e.direction))}</span>${icon("chevron-right", "chev flip")}</summary>
    <div class="body"><dl class="trail">
      ${same ? "" : row("ledger.amount", amount(signed(e.amount, e.direction)))}
      ${same ? "" : row("ledger.rate", ltr(rateToString(e.fx)))}
      ${row("ledger.source", same ? esc(t("ledger.source.identity")) : e.fx.isSample ? esc(t("ledger.source.sample")) : data(e.fx.source))}
      ${same ? "" : row("ledger.asof", day(e.fx.asOf))}
      ${e.fxReason ? row("ledger.reason", data(e.fxReason)) : ""}
      ${row("ledger.captured", ltr(e.fx.capturedAt.replace("T", " ").slice(0, 16) + " UTC"))}
      ${row("ledger.confirmed", e.person !== undefined ? t("ledger.named", { name: name(e.person), date: day(e.confirmedAt) }) : t("ledger.person", { date: day(e.confirmedAt) }))}
      ${row("ledger.assist", e.readBy === "offline-mock" ? esc(t("ledger.assist.mock")) : e.readBy ? ltr(e.readBy) : esc(t("ledger.assist.none")))}</dl>
      ${e.check ? `<p class="${e.check.state === "question" ? "alert" : "checked"}">${icon(e.check.state === "question" ? "circle-dashed" : "check")}<span>${t("ledger.named", { name: name(e.check.by), date: day(e.check.at) })}${e.check.note ? `<br>${data(e.check.note)}` : ""}</span></p>` : ""}
      ${code(arithmetic(e))}
      ${extra}</div></details></li>`;
  }
  /** The way to correct an entry: a button, or the field once it was pressed. */
  function correction(e: EntryModel, open: boolean, error: string | null): string {
    if (e.replaced) return "";
    return open ? `<div class="fix"><label for="fix-${e.entryId}">${t("ledger.newamount", { currency: ltr(e.amount.currency) })}</label><input id="fix-${e.entryId}" dir="ltr" inputmode="decimal" autocomplete="off" ${error ? 'aria-invalid="true"' : ""}>
        ${error ? `<small class="bad">${esc(kit.problem(error))}</small>` : ""}
        <div class="acts"><button id="fs-${e.entryId}" class="main" data-act="save-fix" data-v="${e.entryId}">${esc(t("ledger.save"))}</button><button id="fc-${e.entryId}" class="quiet" data-act="cancel-fix">${esc(t("ledger.cancel"))}</button></div></div>`
      : `<button id="fx-${e.entryId}" class="plainbtn" data-act="fix" data-v="${e.entryId}">${esc(t("ledger.correct"))}</button>`;
  }

  /** `foot` says what the reminders are worth where this is shown. */
  function calendarView({ today, now, taxYearStart, deadlines }: DatesModel, sub: string, foot: MessageKey = "cal.remind.note"): string {
    const [first, ...rest] = deadlines, year = (y: number) => ltr(yearName({ taxYearStart }, y));
    if (!first) return `<div class="head"><h1>${esc(t("cal.title"))}</h1></div><div class="state"><p>${esc(t("cal.none"))}</p></div>`;
    const unsure = (d: DeadlineOut) => (d.confidence === "unconfirmed" ? `<span class="mode">${esc(t("cal.unconfirmed"))}</span>` : "");
    const reminders = (d: DeadlineOut) => {
      const next = d.reminders.filter((r) => r.at > now);
      return next.length ? `<div class="remind">${next.map((r, i) => `<p>${esc(t(next.length > 1 && i === next.length - 1 ? "cal.last" : "cal.reminder"))}<b>${esc(part(addDays(d.date, -r.days), { day: "numeric", month: "short" }))}</b></p>`).join("")}</div>` : "";
    };
    const about = (d: DeadlineOut) => `<p>${words(d.when)}</p>${d.movedFrom ? `<p class="soft">${t("cal.moved", { date: day(d.movedFrom) })}</p>` : ""}
        <p class="soft">${t("cal.year", { year: year(d.taxYear) })}. ${esc(t("cal.source"))}: <a href="${esc(d.source.url)}" target="_blank" rel="noopener">${data(d.source.publisher)}${icon("external-link")}</a></p>`;
    const fold = (d: DeadlineOut, title: string, small: string, body: string) => `<details class="drawer" data-fold="date-${d.date}-${esc(d.id)}" ${host.open.has(`date-${d.date}-${d.id}`) ? "open" : ""}><summary><span><span class="name">${title}</span><small>${small}</small></span>${icon("chevron-right", "chev flip")}</summary><div class="drawn">${body}</div></details>`;
    return `
  <div class="head"><h1><span class="lab">${esc(t("cal.next", { when: daysLeft(first, today) }))}</span><time class="figure" datetime="${first.date}">${esc(part(first.date, { day: "numeric", month: "long" }))}</time></h1></div>
  <ol class="dates tile"><li class="first"><h2>${words(first.name)}</h2>${unsure(first)}${reminders(first)}
      ${fold(first, esc(t("cal.who")), t("cal.year", { year: year(first.taxYear) }), about(first))}</li>
    ${rest.map((d) => `<li>${fold(d, words(d.name), `${day(d.date)}${comma()} ${esc(daysLeft(d, today))}`, `${unsure(d)}${about(d)}${reminders(d)}`)}</li>`).join("")}</ol>
  <p class="soft">${sub ? `${sub}. ` : ""}${esc(t(foot))}</p>`;
  }

  interface Overview { figure: FigureModel; waiting: readonly WaitingModel[]; waitingCount: number; unreadable: number; unread: number; questions?: number; /** One quiet line that leads to the set-aside screen. */ note?: string; /** What is due inside the days a person chose. */ due?: { title: string; small: string } | null; income: Income; conversions: readonly Pick<EntryModel, "entryId" | "date" | "direction" | "amount" | "home" | "fx">[] }
  /** The home screen: one figure, what waits, and one button. Every figure comes from the same ledger the other screens use. `act` is that button, for a person who may add a page, and `more` the quiet way to the pages already here. */
  function overviewView(o: Overview, act = "", more = ""): string {
    const { figure, waitingCount: n } = o, fresh = !n && !o.unread && !o.unreadable && !o.conversions.length && figure.receipts.minor === 0n, w = o.waiting[0];
    const row = (title: string, small = "") => `<span><b>${title}</b>${small ? `<small>${small}</small>` : ""}</span>${icon("chevron-right", "chev flip")}`;
    const link = (to: string, title: string, small = "", id = "") => `<li><a ${id ? `id="${id}"` : ""} class="row" href="#${to}">${row(title, small)}</a></li>`;
    const first = w && (w.name ? esc(w.name) : `${data(w.fields.description)}${w.fields.date && isIsoDate(w.fields.date) ? `${comma()} ${day(w.fields.date)}` : ""}`);
    const due = o.due ? link("calendar", esc(o.due.title), o.due.small, "n-due") : "";
    if (fresh) return `<div class="board fresh"><div class="state alone">${leaf()}<h1>${esc(t("home.none"))}</h1><p class="soft">${esc(t("over.fresh"))}</p></div>${due ? `<div class="tile"><ul class="other">${due}</ul></div>` : ""}${act ? `<div class="acts">${act}</div>` : ""}</div>`;
    return `
  <div class="board">
    <section class="slip">${aside(figure)}</section>
    <div class="tile">
      ${n && w ? `<ul class="todo-list" aria-label="${esc(t("over.waiting"))}"><li><button id="w-${w.docId}" class="row" data-act="open-doc" data-v="${w.docId}">${row(esc(t(n === 1 ? "over.wait.one" : "over.wait.other", { n })), first!)}</button></li></ul>` : ""}
      <ul class="other">${due}${o.questions ? link("ledger", esc(t("over.questions", { n: o.questions }))) : ""}
      ${o.unreadable ? link("documents", esc(t("over.unreadable", { n: o.unreadable }))) : ""}
      ${o.unread && !n ? link("documents", esc(t("over.unread", { n: o.unread })), esc(t("over.nowait"))) : ""}
      ${o.note ? link("setaside", esc(o.note), "", "n-tips") : ""}
      ${link("setaside", esc(t("home.made")), "", "n-setaside")}</ul>
      ${drawer("income", t("over.income"), `${incomeView(o.income, figure.answer.currency)}
      ${o.conversions.length ? `<section class="rates"><h3>${esc(t("over.fx"))}</h3>
      <ul>${o.conversions.map((e) => `<li><button id="r-${e.entryId}" data-act="open-entry" data-v="${e.entryId}"><span class="date">${day(e.date)}</span><strong class="n">${amount(signed(e.home, e.direction))}</strong>${icon("chevron-right", "chev flip")}</button></li>`).join("")}</ul></section>` : ""}`)}</div>
    ${act || more ? `<div class="acts">${act}${more}</div>` : ""}
  </div>`;
  }

  /** One row of months per currency on a shared scale, so rows compare without a colour each. */
  function incomeView({ months, rows }: Income, home: string): string {
    const top = rows.flatMap((r) => r.byMonth).reduce((m, x) => (x.minor > m ? x.minor : m), 0n);
    const short = (m: Money) => new Intl.NumberFormat(host.locale().tag, { notation: "compact", maximumFractionDigits: 1 }).format(Number(m.minor) / 10 ** exponentOf(m.currency));
    const name = (m: string) => esc(part(m, { month: "long", year: "numeric" }));
    const used = months.map((m, i) => ({ m, i })).filter(({ i }) => rows.some((r) => r.byMonth[i]!.minor > 0n || r.waiting[i]));
    const marks = rows.some((r) => r.waiting.some(Boolean));
    if (!rows.length) return `<section class="income"><p class="soft">${esc(t("over.income.empty"))}</p></section>`;
    return `<section class="income">
    <div class="rows">${rows.map((r) => {
      const best = r.byMonth.reduce((b, x, i) => (x.minor > r.byMonth[b]!.minor ? i : b), 0);
      return `<div class="cur-row"><div class="cur-name"><b>${ltr(r.currency)}</b>${r.original.minor > 0n ? `<span>${amount(r.original)}</span>${r.currency === home ? "" : `<small>${amount(r.home)}</small>`}` : `<small>${esc(t("over.nothing"))}</small>`}</div>
      <div class="months" aria-hidden="true">${r.byMonth.map((m, i) => `<div class="${m.minor > 0n || r.waiting[i] ? "on" : ""}">${r.waiting[i] ? `<i class="dot"></i>` : ""}${m.minor > 0n ? `${i === best ? `<em>${data(short(m))}</em>` : ""}<i class="col" style="height:${Math.max(2, share(m.minor, top) * 0.72)}%"></i>` : ""}${m.minor > 0n || r.waiting[i] ? `<span class="tip">${name(months[i]!)}<br>${m.minor > 0n ? amount(m) : esc(t("over.dot"))}</span>` : ""}</div>`).join("")}</div></div>`;
    }).join("")}
    <div class="cur-row axis" aria-hidden="true"><div></div><div class="months">${months.map((m, i) => `<div>${i % 3 === 0 ? `<span>${esc(part(m, { month: "short" }))}</span>` : ""}</div>`).join("")}</div></div></div>
    ${marks ? `<p class="key"><i class="dot"></i>${esc(t("over.dot"))}</p>` : ""}
    <details class="figures" data-fold="figures" ${host.open.has("figures") ? "open" : ""}><summary>${icon("chevron-right", "chev flip")}${esc(t("over.figures"))}</summary>
      <div class="pan" tabindex="0"><table><thead><tr><th>${esc(t("over.month"))}</th>${rows.map((r) => `<th class="n">${ltr(r.currency === home ? home : `${r.currency} > ${home}`)}</th>`).join("")}${marks ? `<th class="n">${esc(t("over.marks"))}</th>` : ""}</tr></thead><tbody>${used.map(({ m, i }) => `<tr><td>${name(m)}</td>${rows.map((r) => `<td class="n">${r.byMonth[i]!.minor > 0n ? ltr(formatAmount(r.byMonth[i]!)) : ""}</td>`).join("")}${marks ? `<td class="n">${rows.reduce((n, r) => n + r.waiting[i]!, 0) || ""}</td>` : ""}</tr>`).join("")}</tbody></table></div></details>
  </section>`;
  }

  return { kit, langPick, notice, drawer, nav, top, side, back, readingNow, pageStatus, readingView, lineView, fieldsForm, rateForm, traceSteps, arithmetic, setAsideView, ledgerList, correction, calendarView, overviewView, yearName, daysLeft, facts, whoWhen, signed };
}
export type Views = ReturnType<typeof createViews>;
