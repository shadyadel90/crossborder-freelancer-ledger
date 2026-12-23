import { type TraceStep, microUsdToText } from "@ledger/ai";
import { CURRENCIES, type Deadline, DISCLAIMER, type LockedEntry, type Money, type RulePack, type SetAside, addDays, exponentOf, isIsoDate, money, rateToString, reminderTimes, toDecimal } from "@ledger/domain";
import { type MessageKey, formatAmount, formatDate, plural } from "@ledger/i18n";
import { type Host, createKit, esc, share } from "./kit.ts";
import type { EntryModel, Income, LineModel, RateDraft, ReadingModel, WaitingModel } from "./models.ts";

const FIELD_ERROR: Record<string, string> = { BAD_DATE: "date", FUTURE_DATE: "date", BAD_CURRENCY: "currency", BAD_AMOUNT: "amount", BAD_DIRECTION: "direction" };
const RATE_ERROR: Record<string, string> = { BAD_RATE: "rate", RATE_SOURCE: "source", BAD_RATE_DATE: "asOf", RATE_REASON: "reason" };

/** The screens. Each one is a function from a model to markup, and buttons only carry a name for the page to act on. */
export function createViews(host: Host) {
  const kit = createKit(host), { t, icon, amount, copied, day, data, note, ltr, part, list, fold, code } = kit;
  const comma = () => (host.lang() === "ar" ? "،" : ",");
  const signed = (m: Money, direction: "in" | "out") => (direction === "out" ? money(-m.minor, m.currency) : m);
  /** A tax year that crosses January is written with both years. */
  const yearName = (pack: RulePack, y: number) => (pack.taxYearStart.month === 1 ? String(y) : `${y}/${String(y + 1).slice(2)}`);
  const daysLeft = (d: Deadline, today: string) => {
    const n = Math.round((Date.parse(d.date) - Date.parse(today)) / 86_400_000);
    return n === 0 ? t("cal.today") : t(`cal.days.${plural(host.locale(), n)}`, { n });
  };

  const langPick = () => `<div class="pick lang" role="group" aria-label="${esc(t("lang.pick"))}">
    <button id="l-en" data-act="lang" data-v="en" lang="en" aria-pressed="${host.lang() === "en"}">English</button>
    <button id="l-ar" data-act="lang" data-v="ar" lang="ar" aria-pressed="${host.lang() === "ar"}">العربية</button>
  </div>`;
  /** The disclaimer in the exact words it was given, on every screen. Arabic adds a translation above it. */
  const notice = (second: MessageKey = "app.sample") => `<aside class="notice">
    ${host.lang() === "ar" ? `<p class="legal">تقديرات فقط. ليست استشارة ضريبية أو قانونية أو محاسبية مرخّصة. تلزم مراجعة كل حزمة قواعد مع محاسب مرخّص في بلدك.</p>` : ""}
    <p class="${host.lang() === "ar" ? "" : "legal"}" lang="en" dir="ltr">${esc(DISCLAIMER)}</p>
    <p class="soft">${esc(t(second))}</p>
  </aside>`;
  const nav = (items: readonly { view: string; label: MessageKey; icon: string }[], current: string, foot: string) => `<nav class="nav" aria-label="${esc(t("app.name"))}">${items.map((v) => `
  <a id="n-${v.view}" href="#${v.view}" ${v.view === current ? 'aria-current="page"' : ""}>${icon(v.icon)}<span>${esc(t(v.label))}</span></a>`).join("")}
  <p class="where">${foot}</p>
</nav>`;

  /** The page's own state in a list of pages. `lines` is null before the first reading. */
  function pageStatus(lines: number | null, done: number): { key: MessageKey; cls: string } {
    if (lines === null) return { key: "docs.toread", cls: "todo" };
    if (lines === 0) return { key: "docs.nothing", cls: "warn" };
    return done >= lines ? { key: "docs.locked", cls: "done" } : { key: "docs.waiting", cls: "wait" };
  }

  function readingView(r: ReadingModel): string {
    if (!r.lines.length) return `<p class="alert">${icon("triangle-alert")}${esc(t("fields.none"))}</p>`;
    return `
    ${r.flags.length ? `<p class="alert">${icon("triangle-alert")}${esc(t("fields.flag"))}</p>` : ""}
    <p class="soft legend">${esc(t("fields.note"))}</p>
    <ol class="lines">${r.lines.map(lineView).join("")}</ol>`;
  }

  function lineView(l: LineModel): string {
    const { key, index: i } = l;
    if (l.checked) {
      const c = l.checked, land = l.landing, same = land?.fx.source === "IDENTITY";
      return `<li class="line ink">
      <div class="sum"><span>${day(c.date)}</span><span class="what-for">${data(c.description)}</span><span>${esc(t(c.direction === "in" ? "field.in" : "field.out"))}</span><strong>${amount(c.amount)}</strong></div>
      ${l.rate ? rateForm(l.rate, key, i) : ""}
      ${land ? `<div class="convert"><span>${same ? esc(t("line.same")) : `${ltr(`1 ${land.fx.base} = ${rateToString(land.fx)} ${land.fx.quote}`)}<br><small>${rateFrom(land.fx)}</small>`}</span>
        <span class="lands">${esc(t("line.home"))} <strong>${amount(land.home)}</strong>${land.effect ? `<br><small>${t("line.effect", { amount: amount(land.effect, true) })}</small>` : ""}</span>
      ${l.locked ? `<p class="stamp">${icon("lock")}${esc(t("act.locked"))}</p>` : `<div class="acts"><button id="k-${key}" class="main" data-act="lock" data-v="${i}">${icon("lock")}${esc(t("act.lock"))}</button><button id="u-${key}" class="quiet" data-act="unconfirm" data-v="${i}">${esc(t("act.edit"))}</button></div>`}</div>` : ""}
      ${l.error && !RATE_ERROR[l.error] ? `<p class="alert">${icon("x")}${esc(kit.problem(l.error))}</p>` : ""}
    </li>`;
    }
    return `<li class="line">${fieldsForm(l)}</li>`;
  }
  const rateFrom = (fx: { isSample: boolean; source: string; asOf: string }) => (fx.isSample ? t("line.sample", { date: day(fx.asOf) }) : t("line.from", { source: data(fx.source), date: day(fx.asOf) }));

  /** One entry's fields, as copied by the reader or as typed. `act` names what the button does. */
  function fieldsForm(l: LineModel, act = "confirm"): string {
    const f = l.draft, { key, index: i } = l;
    const wrap = (name: "date" | "description" | "direction" | "amount" | "currency", control: string) => {
      const blank = f[name] === null, bad = l.error && FIELD_ERROR[l.error] === name;
      const text = bad ? kit.problem(l.error!) : blank && act === "confirm" ? t(`blank.${name}` as MessageKey) : "";
      return `<div class="f f-${name} ${bad || (blank && act === "confirm") ? "need" : f[name] !== l.proposed[name] || act !== "confirm" ? "mine" : ""}"><label for="${name}-${key}">${esc(t(`field.${name}`))}</label>${control}${text ? `<small id="h-${name}-${key}">${esc(text)}</small>` : ""}</div>`;
    };
    const attrs = (name: string) => `id="${name}-${key}" data-field="${name}" data-v="${i}" ${l.error || f[name as "date"] === null ? `aria-describedby="h-${name}-${key}"` : ""} ${l.error && FIELD_ERROR[l.error] === name ? 'aria-invalid="true"' : ""}`;
    return `<div class="grid">
    ${wrap("date", `<input ${attrs("date")} dir="ltr" inputmode="numeric" autocomplete="off" placeholder="YYYY-MM-DD" value="${esc(f.date ?? "")}">`)}
    ${wrap("direction", `<select ${attrs("direction")}>${f.direction === null ? `<option value="">${esc(t("field.choose"))}</option>` : ""}<option value="in" ${f.direction === "in" ? "selected" : ""}>${esc(t("field.in"))}</option><option value="out" ${f.direction === "out" ? "selected" : ""}>${esc(t("field.out"))}</option></select>`)}
    ${wrap("amount", `<input ${attrs("amount")} dir="ltr" inputmode="decimal" autocomplete="off" value="${esc(f.amount ?? "")}">`)}
    ${wrap("currency", `<select ${attrs("currency")} dir="ltr">${f.currency === null ? `<option value=""></option>` : ""}${CURRENCIES.map((c) => `<option ${c === f.currency ? "selected" : ""}>${c}</option>`).join("")}</select>`)}
    ${wrap("description", `<input ${attrs("description")} dir="auto" autocomplete="off" value="${esc(f.description)}">`)}
    ${l.error && !FIELD_ERROR[l.error] ? `<p class="alert wide" role="alert">${icon("x")}${esc(kit.problem(l.error))}</p>` : ""}
    <div class="acts"><button id="ok-${key}" class="main" data-act="${act}" data-v="${i}">${icon("check")}${esc(t("act.confirm"))}</button></div></div>`;
  }

  function rateForm(r: RateDraft, key: string, i: number): string {
    const field = (name: "rate" | "source" | "asOf" | "reason", label: string, attrs: string, hint = "") => {
      const bad = r.error !== null && RATE_ERROR[r.error] === name, text = bad ? kit.problem(r.error!) : hint;
      return `<div class="f mine f-${name} ${bad ? "need" : ""}"><label for="${name}-${key}">${label}</label><input id="${name}-${key}" data-rate="${name}" data-v="${i}" value="${esc(r[name] ?? "")}" autocomplete="off" ${text ? `aria-describedby="h-${name}-${key}"` : ""} ${bad ? 'aria-invalid="true"' : ""} ${attrs}>${text ? `<small id="h-${name}-${key}">${esc(text)}</small>` : ""}</div>`;
    };
    return `<div class="rate-form">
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

  function stripOf(s: SetAside): string {
    const parts = [
      ...s.buckets.map((b, i) => ({ cls: `tax${i}`, label: t(b.labelKey as MessageKey), m: b.amount })),
      { cls: "yours", label: t("set.yours"), m: s.yours },
      { cls: "spent", label: t("set.expenses"), m: s.expenses },
    ];
    if (s.receipts.minor <= 0n) return "";
    return `<div class="strip" aria-hidden="true">${parts.map((p) => `<span class="${p.cls}" style="flex-basis:${share(p.m.minor, s.receipts.minor)}%"></span>`).join("")}</div>
    <dl class="stubs">${parts.map((p) => `<div class="${p.cls}"><dt>${esc(p.label)}</dt><dd>${amount(p.m)}</dd></div>`).join("")}</dl>`;
  }

  function setAsideView({ pack, setAside: s, taxYear, used }: { pack: RulePack; setAside: SetAside; taxYear: number; used: number }): string {
    return `
  <div class="head"><h1>${t("set.title", { amount: amount(s.total) })}</h1><p>${t("set.sub", { year: ltr(yearName(pack, taxYear)), n: used })}</p></div>
  <section class="slip" aria-label="${esc(t("set.receipts"))}">
    <p class="slip-top"><span>${esc(t("set.receipts"))}</span><strong>${amount(s.receipts)}</strong></p>
    ${stripOf(s)}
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

  const ledgerList = (home: string, rows: readonly EntryModel[], extra: (e: EntryModel) => string) => `
  <ul class="ledger"><li class="cols-head" aria-hidden="true"><span>${esc(t("ledger.date"))}</span><span>${esc(t("ledger.description"))}</span><span class="n">${esc(t("ledger.amount"))}</span><span class="n">${esc(t("ledger.rate"))}</span><span class="n">${t("ledger.home", { currency: ltr(home) })}</span><span></span></li>
  ${rows.map((e) => entryView(e, extra(e))).join("")}</ul>`;

  const name = (person: string | null | undefined) => (person ? data(person) : esc(t("ledger.nobody")));
  function entryView(e: EntryModel, extra: string): string {
    const same = e.fx.source === "IDENTITY", old = e.replaced;
    const row = (k: MessageKey, v: string) => `<div><dt>${esc(t(k))}</dt><dd>${v}</dd></div>`;
    return `<li class="entry ${old ? "old" : ""}"><details data-fold="${e.entryId}" ${host.open.has(e.entryId) ? "open" : ""}>
    <summary><span class="date">${day(e.date)}</span><span class="desc">${data(e.description)}${old ? `<small>${esc(t("ledger.replaced"))}</small>` : e.correctsEntryId ? `<small>${esc(t("ledger.correction"))}</small>` : ""}${e.check && !old ? `<small class="${e.check.state}">${esc(t(e.check.state === "question" ? "ledger.question" : "ledger.checked"))}</small>` : ""}</span>
      <span class="n orig">${same ? "" : amount(signed(e.amount, e.direction))}</span><span class="n rate">${same ? "" : ltr(rateToString(e.fx))}</span><span class="n home">${amount(signed(e.home, e.direction))}</span>${icon("chevron-right", "chev flip")}</summary>
    <div class="body"><dl class="trail">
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

  function calendarView({ pack, today, now, deadlines }: { pack: RulePack; today: string; now: string; deadlines: readonly Deadline[] }, sub: string): string {
    const told = new Set<string>(); // four dates share one explanation, and reading it once is enough
    return `
  <div class="head"><h1>${esc(t("cal.title"))}</h1><p>${sub}</p></div>
  <ol class="dates">${deadlines.map((d) => {
    const c = pack.citations[d.rule.citation]!, noted = d.rule.confidence === "unconfirmed";
    const next = reminderTimes(d, pack).filter((r) => r.at > now);
    const html = `<li><time datetime="${d.date}"><b>${esc(part(d.date, { day: "numeric" }))}</b><span>${esc(part(d.date, { month: "long" }))}<br>${esc(part(d.date, { year: "numeric" }))}</span></time>
      <div><h2>${esc(t(d.rule.labelKey as MessageKey))}</h2><p class="when">${esc(daysLeft(d, today))}${noted ? ` <span class="mode warnmode">${esc(t("cal.unconfirmed"))}</span>` : ""}</p>
        ${told.has(d.rule.appliesWhen) ? "" : `<p class="applies">${note(d.rule.appliesWhen)}</p>`}
        ${d.movedFrom ? `<p class="soft">${t("cal.moved", { date: day(d.movedFrom) })}</p>` : ""}
        <p class="soft">${t("cal.year", { year: ltr(yearName(pack, d.taxYear)) })}. ${esc(t("cal.source"))}: <a href="${esc(c.url)}" target="_blank" rel="noopener">${data(c.publisher)}${icon("external-link")}</a></p></div>
      <div class="remind"><p>${esc(t("cal.remind"))}</p><ul>${next.map((r) => `<li>${esc(formatDate(host.locale(), addDays(d.date, -r.days)))}</li>`).join("")}</ul></div></li>`;
    told.add(d.rule.appliesWhen);
    return html;
  }).join("")}</ol><p class="soft">${esc(t("cal.remind.note"))}</p>
  <section class="sources"><h2>${esc(t("cal.notes"))}</h2><ul class="dashes">${pack.notes.map((n) => { const c = pack.citations[n.citation]!; return `<li>${note(n.text)} <a href="${esc(c.url)}" target="_blank" rel="noopener">${data(c.publisher)}${icon("external-link")}</a></li>`; }).join("")}</ul><p class="soft">${esc(t("cal.notes.why"))}</p></section>`;
  }

  interface Overview { pack: RulePack; today: string; taxYear: number; setAside: SetAside; waiting: readonly WaitingModel[]; waitingCount: number; unreadable: number; unread: number; questions?: number; deadlines: readonly Deadline[]; income: Income; conversions: readonly Pick<EntryModel, "entryId" | "date" | "direction" | "amount" | "home" | "fx">[] }
  /** The freelancer's home screen. Every figure comes from the same ledger the other screens use. `start` is the first step, for an account with nothing in it. */
  function overviewView(o: Overview, start = ""): string {
    const { pack, waitingCount: n } = o, fresh = !n && !o.unread && !o.unreadable && !o.conversions.length && o.setAside.receipts.minor === 0n;
    return `
  <div class="head"><h1>${esc(n ? t(n === 1 ? "over.wait.one" : "over.wait.other", { n }) : t("over.none"))}</h1><p>${t("over.sub", { year: ltr(yearName(pack, o.taxYear)) })}</p></div>
  <div class="board">
    <section class="slip aside"><div class="slip-top"><h2>${esc(t("over.aside"))}</h2><a class="aside-link" href="#setaside">${esc(t("over.detail"))}</a></div>
      <p class="figure">${amount(o.setAside.total)}</p><p class="soft">${t("over.of", { amount: amount(o.setAside.receipts) })}. ${esc(t("set.rates"))}.</p>
      ${stripOf(o.setAside)}</section>
    <section class="todo-list"><h2>${esc(t("over.waiting"))}</h2>
      ${n ? `<ul>${o.waiting.slice(0, 4).map(({ docId, index, fields: f, checked: c }) => {
        const m = c ? amount(signed(c.amount, c.direction)) : f.amount && f.currency ? copied(f.amount, f.currency, f.direction === "out") : `<span class="need">${esc(f.amount ? t("blank.currency") : t("over.blank"))}</span>`;
        return `<li><button id="w-${docId}-${index}" class="${c ? "ink" : "copy"}" data-act="open-doc" data-v="${docId}"><span>${data(f.description)}<small>${f.date && isIsoDate(f.date) ? day(f.date) : esc(t("blank.date"))}${comma()} ${esc(f.direction ? t(f.direction === "in" ? "field.in" : "field.out") : t("blank.direction"))}</small></span>${m}${icon("chevron-right", "chev flip")}</button></li>`;
      }).join("")}</ul>${n > 4 ? `<p class="soft">${esc(t("over.more", { n: n - 4 }))}</p>` : ""}` : `<p class="soft">${esc(t(fresh ? "over.fresh" : "over.nowait"))}</p>${fresh ? start : ""}`}
      ${o.questions ? `<p class="ask">${icon("circle-dashed")}<a href="#ledger">${esc(t("over.questions", { n: o.questions }))}</a></p>` : ""}
      ${o.unreadable ? `<p class="alert">${icon("triangle-alert")}${esc(t("over.unreadable", { n: o.unreadable }))}</p>` : ""}
      ${o.unread ? `<a class="aside-link" href="#documents">${esc(t("over.unread", { n: o.unread }))}</a>` : ""}</section>
    ${incomeView(o.income, pack.homeCurrency)}
    <section class="next"><h2>${esc(t("over.dates"))}</h2><ol>${o.deadlines.map((d) => `<li><time datetime="${d.date}">${day(d.date)}</time><span>${esc(t(d.rule.labelKey as MessageKey))}<small>${esc(daysLeft(d, o.today))}${d.rule.confidence === "unconfirmed" ? `. ${esc(t("cal.unconfirmed"))}` : ""}</small><small>${note(d.rule.appliesWhen)}</small></span></li>`).join("")}</ol>
      <a class="aside-link" href="#calendar">${esc(t("over.dates.all"))}</a></section>
    <section class="rates"><h2>${esc(t("over.fx"))}</h2><p class="soft">${esc(t(o.conversions.every((e) => e.fx.isSample) && o.conversions.length ? "over.fx.sub" : "over.fx.own"))}</p>
      <ul>${o.conversions.map((e) => `<li><button id="r-${e.entryId}" data-act="open-entry" data-v="${e.entryId}"><span class="date">${day(e.date)}</span><span class="n orig">${amount(signed(e.amount, e.direction))}</span><span class="n rate">${ltr(`x ${rateToString(e.fx)}`)}</span><strong class="n">${amount(signed(e.home, e.direction))}</strong>${icon("chevron-right", "chev flip")}</button></li>`).join("")}</ul>
      <a class="aside-link" href="#ledger">${esc(t("over.fx.all"))}</a></section>
  </div>`;
  }

  /** One row of months per currency on a shared scale, so rows compare without a colour each. */
  function incomeView({ months, rows }: Income, home: string): string {
    const top = rows.flatMap((r) => r.byMonth).reduce((m, x) => (x.minor > m ? x.minor : m), 0n);
    const short = (m: Money) => new Intl.NumberFormat(host.locale().tag, { notation: "compact", maximumFractionDigits: 1 }).format(Number(m.minor) / 10 ** exponentOf(m.currency));
    const name = (m: string) => esc(part(m, { month: "long", year: "numeric" }));
    const used = months.map((m, i) => ({ m, i })).filter(({ i }) => rows.some((r) => r.byMonth[i]!.minor > 0n || r.waiting[i]));
    const marks = rows.some((r) => r.waiting.some(Boolean));
    if (!rows.length) return `<section class="income"><h2>${esc(t("over.income"))}</h2><p class="soft">${esc(t("over.income.empty"))}</p></section>`;
    return `<section class="income"><h2>${esc(t("over.income"))}</h2><p class="soft">${t("over.income.sub", { currency: ltr(home) })}</p>
    <div class="rows">${rows.map((r) => {
      const best = r.byMonth.reduce((b, x, i) => (x.minor > r.byMonth[b]!.minor ? i : b), 0);
      return `<div class="cur-row"><div class="cur-name"><b>${ltr(r.currency)}</b>${r.original.minor > 0n ? `<span>${amount(r.original)}</span>${r.currency === home ? "" : `<small>${amount(r.home)}</small>`}` : `<small>${esc(t("over.nothing"))}</small>`}</div>
      <div class="months" aria-hidden="true">${r.byMonth.map((m, i) => `<div class="${m.minor > 0n || r.waiting[i] ? "on" : ""}">${r.waiting[i] ? `<i class="dot"></i>` : ""}${m.minor > 0n ? `${i === best ? `<em>${data(short(m))}</em>` : ""}<i class="col" style="height:${Math.max(2, share(m.minor, top) * 0.72)}%"></i>` : ""}${m.minor > 0n || r.waiting[i] ? `<span class="tip">${name(months[i]!)}<br>${m.minor > 0n ? amount(m) : esc(t("over.dot"))}</span>` : ""}</div>`).join("")}</div></div>`;
    }).join("")}
    <div class="cur-row axis" aria-hidden="true"><div></div><div class="months">${months.map((m, i) => `<div>${i % 3 === 0 ? `<span>${esc(part(m, { month: "short" }))}</span>` : ""}</div>`).join("")}</div></div></div>
    ${marks ? `<p class="key"><i class="dot"></i>${esc(t("over.dot"))}</p>` : ""}
    <details class="figures" data-fold="income" ${host.open.has("income") ? "open" : ""}><summary>${icon("chevron-right", "chev flip")}${esc(t("over.figures"))}</summary>
      <div class="pan" tabindex="0"><table><thead><tr><th>${esc(t("over.month"))}</th>${rows.map((r) => `<th class="n">${ltr(r.currency === home ? home : `${r.currency} > ${home}`)}</th>`).join("")}${marks ? `<th class="n">${esc(t("over.marks"))}</th>` : ""}</tr></thead><tbody>${used.map(({ m, i }) => `<tr><td>${name(m)}</td>${rows.map((r) => `<td class="n">${r.byMonth[i]!.minor > 0n ? ltr(formatAmount(r.byMonth[i]!)) : ""}</td>`).join("")}${marks ? `<td class="n">${rows.reduce((n, r) => n + r.waiting[i]!, 0) || ""}</td>` : ""}</tr>`).join("")}</tbody></table></div></details>
  </section>`;
  }

  return { kit, langPick, notice, nav, pageStatus, readingView, lineView, fieldsForm, rateForm, traceSteps, arithmetic, stripOf, setAsideView, ledgerList, correction, calendarView, overviewView, yearName, daysLeft };
}
export type Views = ReturnType<typeof createViews>;
