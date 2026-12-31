import icons from "virtual:icons";
import { microUsdToText } from "@ledger/ai";
import { type Lang, type MessageKey, countryName, formatDate, hasMessage, localeFor } from "@ledger/i18n";
import { createViews, esc, share, toLatinDigits } from "@ledger/ui";
import type { Level } from "@ledger/domain/rules/browser";
import { ApiError, api, speakFor } from "./api.ts";

/** The panel for the people who run the service. It asks its own part of the server, which has no way to a ledger. */
const VIEWS = ["numbers", "countries", "people", "team", "log"] as const;
/** Kept out of the bar: two open from the countries, and one from the corner. */
const MORE = ["requests", "accountants", "me"] as const;
type View = (typeof VIEWS)[number] | (typeof MORE)[number];
const NAV_ICON: Record<(typeof VIEWS)[number], string> = { numbers: "layout-dashboard", countries: "globe", people: "users", team: "shield", log: "list-checks" };
const LEVELS = ["official", "estimate", "basic"] as const, SHOW = ["active", "people", "all"] as const, STATES = ["open", "offered", "accepted", "closed"] as const;
interface Country { code: string; level: Level; version: string | null; readOn: string | null; signed: { name: string; on: string; sample: boolean } | null; workspaces: number; waiting: number }
interface Asked { id: string; country: string; language: Lang; taxYear: number; state: (typeof STATES)[number]; question: string | null; askedAt: string; accountant: string | null; sample: boolean | null; turnedDown: string[] }
interface Accountant { id: string; name: string; country: string; licence: string; issuer: string; languages: string[]; checkedBy: string; checkedOn: string; sample: boolean; disabledAt: string | null; file: { taxYear: number; version: string; signedOn: string | null } | null }
interface Me { id: string; name: string; email: string; role: "admin" | "support"; mustChange: boolean }

const saved = localStorage.getItem("lang");
const state = {
  lang: (saved === "ar" || saved === "en" ? saved : navigator.language.startsWith("ar") ? "ar" : "en") as Lang,
  me: null as Me | null, view: "numbers" as View, data: null as any, problem: null as ApiError | null, loading: true, busy: false,
  form: {} as Record<string, string>, formError: null as ApiError | null, search: "", /** The country that people and requests are shown for. */ country: "", filter: { level: "" as Level | "", show: "active" as (typeof SHOW)[number], byname: "", state: "open" as (typeof STATES)[number] }, codes: null as string[] | null, first: null as { name: string; password: string } | null, done: false, rowError: null as { id: string; error: ApiError } | null,
};
const views = createViews({ lang: () => state.lang, locale: () => localeFor(state.lang, "GB"), icons, open: new Set() });
const { t, icon, day, data, ltr, problem } = views.kit;
const errorText = (e: ApiError) => problem(e.code, e.wait);
const may = () => state.me?.role === "admin";
const role = (r: Me["role"]) => esc(t(`adm.role.${r}`));

const field = (name: string, label: MessageKey, attrs: string, hint?: MessageKey) => `<div class="f"><label for="${name}">${esc(t(label))}</label><input id="${name}" data-form="${name}" required ${attrs} ${hint ? `aria-describedby="h-${name}"` : ""}>${hint ? `<small id="h-${name}">${esc(t(hint))}</small>` : ""}</div>`;
const formError = () => (state.formError ? `<p class="alert" role="alert">${icon("x")}${esc(errorText(state.formError))}</p>` : "");
const passwordForm = (current: MessageKey) => `<form class="stack" data-send="password">${field("current", current, 'type="password" autocomplete="current-password" dir="ltr" maxlength="200"')}${field("fresh", "back.password", 'type="password" autocomplete="new-password" dir="ltr" minlength="10" maxlength="200"', "up.password.hint")}${formError()}${state.done ? `<p class="stamp" role="status">${icon("check")}${esc(t("acct.changed"))}</p>` : ""}<button id="change" class="main">${esc(t("acct.change"))}</button></form>`;

function door(): string {
  const card = state.me ? `<h2>${esc(t("adm.new.title"))}</h2><p>${esc(t("adm.new.why"))}</p>${passwordForm("adm.given")}`
    : `<h2>${esc(t("in.title"))}</h2><form class="stack" data-send="sign-in">${field("email", "in.email", 'type="email" autocomplete="username" dir="ltr" maxlength="254"')}${field("password", "in.password", 'type="password" autocomplete="current-password" dir="ltr" maxlength="200"')}${formError()}<button id="go" class="main">${esc(t("in.go"))}</button></form>`;
  return `<header class="door-top"><span class="brand">${esc(t("adm.title"))}</span>${views.langPick()}</header><main id="main"><section class="why"><h1>${esc(t("adm.title"))}</h1><p class="lede">${esc(t("adm.why"))}</p></section><section class="card">${card}</section></main>`;
}
const head = (title: MessageKey, sub: MessageKey) => `<div class="head"><h1>${esc(t(title))}</h1><p>${esc(t(sub))}</p></div>`;
const rowError = (id: string) => (state.rowError?.id === id ? `<p class="alert" role="alert">${icon("x")}${esc(errorText(state.rowError.error))}</p>` : "");

const nameOf = (code: string) => countryName(localeFor(state.lang, "GB"), code);
const pick = (name: string, label: MessageKey, options: readonly (readonly [value: string, text: string])[], blank?: MessageKey, attrs = "") => `<div class="f"><label for="${name}">${esc(t(label))}</label><select id="${name}" data-form="${name}" ${attrs}>${blank ? `<option value="">${esc(t(blank))}</option>` : ""}${options.map(([v, x]) => `<option value="${esc(v)}">${esc(x)}</option>`).join("")}</select></div>`;
const places = () => { const order = new Intl.Collator(localeFor(state.lang, "GB").tag); return (state.codes ?? []).map((c) => [c, nameOf(c)] as const).sort((a, b) => order.compare(a[1], b[1])); };
const DAY = 'dir="ltr" inputmode="numeric" maxlength="10" autocomplete="off" placeholder="YYYY-MM-DD"';

const SCREENS: Record<View, () => string> = {
  countries() {
    const { level, show, byname } = state.filter, find = byname.toLocaleLowerCase(), all = state.data.countries as Country[], waiting = all.reduce((n, c) => n + c.waiting, 0);
    const rows = all.map((c) => ({ ...c, name: nameOf(c.code) })).filter((c) => (!level || c.level === level) && (show === "all" || c.workspaces > 0 || (show === "active" && c.waiting > 0)) && c.name.toLocaleLowerCase().includes(find)).sort((a, b) => b.waiting - a.waiting || b.workspaces - a.workspaces || a.name.localeCompare(b.name));
    const columns = ["adm.country", "adm.waits", "adm.workspaces", "adm.level", "adm.version", "adm.oldest", "adm.signature"] as const;
    return `${head("adm.n.countries", "adm.countries.sub")}
    <p class="soft" id="rates">${esc(t("adm.rates"))} ${(state.data.rates as { source: "ecb" | "treasury"; day: string | null }[]).map((r) => `${esc(t(`offer.${r.source}`))}: ${r.day ? day(r.day) : esc(t("adm.rates.none"))}`).join(". ")}.</p>
    <div class="acts pairs"><a id="n-requests" class="plainbtn" href="#requests">${esc(t("adm.n.requests"))}: ${waiting}</a><a id="n-accountants" class="plainbtn" href="#accountants">${esc(t("adm.n.accountants"))}</a></div>
    <form class="tools" data-send="countries" role="search">${pick("show", "adm.show", SHOW.map((s) => [s, t(s === "all" ? "adm.any" : `adm.show.${s}`)]))}${pick("level", "adm.level", LEVELS.map((l) => [l, t(`pick.${l}`)]), "adm.any")}<div class="f"><label for="byname">${esc(t("adm.byname"))}</label><input id="byname" data-form="byname" type="search" dir="auto" maxlength="60" autocomplete="off"></div><button id="find" class="plainbtn">${esc(t("adm.apply"))}</button></form>
    ${rows.length ? `<section class="card"><div class="pan" tabindex="0"><table class="counts wide"><thead><tr>${columns.map((k) => `<th${k === "adm.waits" || k === "adm.workspaces" ? ' class="n"' : ""}>${esc(t(k))}</th>`).join("")}</tr></thead><tbody>${rows.map((c) => `<tr><th scope="row">${esc(c.name)}</th><td class="n">${c.waiting ? `<a href="#requests/${c.code}" aria-label="${esc(`${t("adm.waits")}, ${c.name}: ${c.waiting}`)}">${c.waiting}</a>` : 0}</td><td class="n">${c.workspaces ? `<a href="#people/${c.code}" aria-label="${esc(`${t("adm.workspaces")}, ${c.name}: ${c.workspaces}`)}">${c.workspaces}</a>` : 0}</td>
      <td>${esc(t(`pick.${c.level}`))}</td><td>${c.version ? ltr(c.version) : ""}</td><td>${c.readOn ? day(c.readOn) : ""}</td><td>${c.signed ? `${t("ledger.named", { name: data(c.signed.name), date: day(c.signed.on) })}${c.signed.sample ? `<br><small class="question">${esc(t("adm.sample"))}</small>` : ""}` : c.version ? esc(t("adm.unsigned")) : ""}</td></tr>`).join("")}</tbody></table></div></section>` : `<div class="state"><p>${esc(t("adm.nocountry"))}</p></div>`}`;
  },
  requests() {
    const { requests, next, accountants } = state.data as { requests: Asked[]; next: string | null; accountants: Accountant[] };
    return `${views.back("countries", "adm.n.countries")}${head("adm.n.requests", "adm.requests.sub")}
    <form class="tools" data-send="requests" role="search">${pick("state", "help.state", STATES.map((s) => [s, t(`help.state.${s}`)]))}${pick("country", "adm.country", places(), "adm.any")}<button id="find" class="plainbtn">${esc(t("adm.apply"))}</button></form>
    ${requests.length ? `<ul class="rows-list">${requests.map((r) => {
      const fit = accountants.filter((a) => a.country === r.country && !a.disabledAt && !r.turnedDown.includes(a.id));
      const offer = r.state !== "open" ? "" : !fit.length ? `<p class="soft">${esc(t("adm.noone"))}</p>` : may() ? `<div class="offer"><div class="f"><label for="who-${r.id}">${esc(t("adm.offer.who"))}</label><select id="who-${r.id}">${fit.map((a) => `<option value="${a.id}">${esc(`${a.name}, ${a.licence}`)}</option>`).join("")}</select></div><button id="o-${r.id}" class="plainbtn" data-act="offer" data-v="${r.id}">${esc(t("adm.offer"))}</button></div>` : "";
      return `<li><div class="ask-row"><strong>${esc(nameOf(r.country))}</strong><small>${t("adm.asked", { date: day(r.askedAt), year: ltr(String(r.taxYear)) })}</small>${r.question ? `<p class="said">${data(r.question)}</p>` : ""}${r.accountant ? `<small>${t("adm.offered", { name: data(r.accountant) })}${r.sample ? `. ${esc(t("adm.sample"))}` : ""}</small>` : ""}${rowError(r.id)}${offer}</div></li>`; }).join("")}</ul>` : `<div class="state"><p>${esc(t("adm.norequest"))}</p></div>`}
    ${next ? `<button id="older" class="plainbtn" data-act="more-requests">${esc(t("adm.next"))}</button>` : ""}`;
  },
  accountants() {
    const list = state.data.accountants as Accountant[], names = new Intl.DisplayNames(localeFor(state.lang, "GB").tag, { type: "language" });
    return `${views.back("countries", "adm.n.countries")}${head("adm.n.accountants", "adm.accountants.sub")}
    ${list.length ? `<ul class="rows-list">${list.map((a) => `<li><div class="ask-row"><strong>${data(a.name)}</strong><small>${a.sample ? `<span class="question">${esc(t("adm.sample"))}</span><br>` : ""}${esc(nameOf(a.country))}. ${t("adm.licence", { licence: ltr(a.licence), issuer: data(a.issuer) })}<br>${esc(a.languages.map((l) => names.of(l) ?? l).join(state.lang === "ar" ? "، " : ", "))}. ${t("adm.checked", { name: data(a.checkedBy), date: day(a.checkedOn) })}${a.file?.signedOn ? `<br>${t("adm.signed", { version: ltr(a.file.version), date: day(a.file.signedOn) })}` : ""}</small>${a.disabledAt ? `<small class="question">${t("adm.gone", { date: day(a.disabledAt) })}</small>` : ""}${rowError(a.id)}
      ${may() && !a.disabledAt ? `${a.file && !a.file.signedOn ? `<div class="offer"><div class="f"><label for="on-${a.id}">${t("adm.sign.on", { version: ltr(a.file.version) })}</label><input id="on-${a.id}" data-form="on-${a.id}" ${DAY}></div><button id="g-${a.id}" class="plainbtn" data-act="sign" data-v="${a.id}">${esc(t("adm.sign"))}</button></div>` : ""}<button id="x-${a.id}" class="plainbtn stop" data-act="stop" data-v="${a.id}">${esc(t("adm.stop"))}</button>` : ""}</div></li>`).join("")}</ul>` : `<div class="state"><p>${esc(t("adm.noaccountant"))}</p></div>`}
    ${may() ? `<section class="card narrow"><h2>${esc(t("adm.accountant.add"))}</h2><p class="soft">${esc(t("adm.accountant.why"))}</p><form class="stack" data-send="accountant">${field("name", "help.name", 'dir="auto" maxlength="80" autocomplete="off"')}${pick("place", "adm.country", places(), "up.place", "required")}${field("licence", "adm.licence.number", 'dir="ltr" maxlength="60" autocomplete="off"')}${field("issuer", "help.issuer", 'dir="auto" maxlength="120" autocomplete="off"')}${field("languages", "adm.languages", 'dir="ltr" maxlength="40" autocomplete="off"', "adm.languages.hint")}${field("checked", "adm.checked.on", DAY, "adm.day.hint")}${formError()}<button id="add" class="main">${esc(t("adm.add.go"))}</button></form></section>` : ""}`;
  },
  numbers() {
    const { countries, days, mail } = state.data as { mail: { mode: string; waiting: number; staged: number; sent: number; failed: number }; countries: { country: string; owners: number; viewers: number; suspended: number; closed: number }[]; days: { day: string; calls: number; microUsd: string; simulatedMicroUsd: string }[] };
    const calls = days.reduce((n, d) => n + d.calls, 0), most = Math.max(1, ...days.map((d) => d.calls)), simulated = days.reduce((n, d) => n + BigInt(d.simulatedMicroUsd), 0n);
    const columns = [["adm.owners", "owners"], ["adm.viewers", "viewers"], ["adm.suspended", "suspended"], ["adm.closed", "closed"]] as const;
    return `${head("adm.n.numbers", "adm.numbers.sub")}
    <section class="card"><div class="pan" tabindex="0"><table class="counts"><thead><tr><th>${esc(t("adm.country"))}</th>${columns.map(([k]) => `<th class="n">${esc(t(k))}</th>`).join("")}</tr></thead><tbody>${countries.map((c) => `<tr><th scope="row">${esc(countryName(localeFor(state.lang, "GB"), c.country))}</th>${columns.map(([, k]) => `<td class="n">${c[k]}</td>`).join("")}</tr>`).join("")}</tbody></table></div></section>
    <section class="card"><h2>${esc(t("adm.calls"))}</h2><p class="soft">${t("adm.calls.sum", { n: calls, usd: ltr(microUsdToText(simulated)) })}</p>
      <ol class="daily">${days.map((d) => `<li title="${esc(formatDate(localeFor(state.lang, "GB"), d.day))}: ${d.calls}"><i style="height:${share(BigInt(d.calls), BigInt(most))}%"></i><span class="sr">${day(d.day)}: ${d.calls}</span></li>`).join("")}</ol>
      <p class="soft ends"><span>${day(days[0]!.day)}</span><span>${day(days.at(-1)!.day)}</span></p></section>
    <section class="card" id="mail"><h2>${esc(t("adm.mail"))}</h2>${mail.mode === "staged" ? `<p>${esc(t("adm.mail.staged"))}</p>` : ""}<p class="soft">${esc(t("adm.mail.n", { staged: mail.staged, waiting: mail.waiting, failed: mail.failed }))}</p></section>`;
  },
  people() {
    const { people, next } = state.data as { people: { userId: string; name: string; email: string; role: "owner" | "viewer"; country: string; joinedAt: string; suspendedAt: string | null }[]; next: string | null };
    return `${head("adm.n.people", "adm.hold.why")}
    <form class="tools" data-send="search" role="search"><div class="f"><label for="search">${esc(t("adm.search"))}</label><input id="search" data-form="search" type="search" dir="auto" maxlength="80" autocomplete="off"></div>${pick("country", "adm.country", places(), "adm.any")}<button id="find" class="plainbtn">${esc(t("adm.find"))}</button></form>
    ${people.length ? `<ul class="rows-list">${people.map((p) => `<li><div><strong>${data(p.name)}</strong><small>${ltr(p.email)}<br>${esc(t(p.role === "owner" ? "adm.owners" : "adm.viewers"))}. ${esc(countryName(localeFor(state.lang, "GB"), p.country))}. ${t("adm.joined", { date: day(p.joinedAt) })}</small>${p.suspendedAt ? `<small class="question">${t("adm.held", { date: day(p.suspendedAt) })}</small>` : ""}${rowError(p.userId)}</div>
      ${may() ? (p.suspendedAt ? `<button id="p-${p.userId}" class="plainbtn" data-act="restore" data-v="${p.userId}">${esc(t("adm.release"))}</button>` : `<button id="p-${p.userId}" class="plainbtn stop" data-act="suspend" data-v="${p.userId}">${esc(t("adm.hold"))}</button>`) : ""}</li>`).join("")}</ul>` : `<div class="state"><p>${esc(t("adm.nobody"))}</p></div>`}
    ${next ? `<button id="older" class="plainbtn" data-act="more-people">${esc(t("docs.older"))}</button>` : ""}`;
  },
  team() {
    const team = state.data.staff as (Omit<Me, "id"> & { staffId: string; addedAt: string; disabledAt: string | null })[];
    return `${head("adm.n.team", "adm.team.sub")}
    <ul class="rows-list">${team.map((s) => { const other: Me["role"] = s.role === "admin" ? "support" : "admin"; return `<li><div><strong>${data(s.name)}</strong><small>${ltr(s.email)}<br>${role(s.role)}. ${t("adm.joined", { date: day(s.addedAt) })}</small>${s.disabledAt ? `<small class="question">${t("adm.ended", { date: day(s.disabledAt) })}</small>` : s.mustChange ? `<small>${esc(t("adm.waiting"))}</small>` : ""}${rowError(s.staffId)}</div>
      ${may() && s.staffId !== state.me!.id ? `<span class="acts">${s.disabledAt ? "" : `<button id="r-${s.staffId}" class="plainbtn" data-act="role" data-v="${s.staffId}" data-role="${other}">${esc(t(`adm.make.${other}`))}</button>`}<button id="s-${s.staffId}" class="plainbtn ${s.disabledAt ? "" : "stop"}" data-act="${s.disabledAt ? "enable" : "disable"}" data-v="${s.staffId}">${esc(t(s.disabledAt ? "adm.enable" : "adm.disable"))}</button></span>` : ""}</li>`; }).join("")}</ul>
    ${state.first ? `<section class="card"><p>${t("adm.first", { name: data(state.first.name) })}</p><p class="code-slip" dir="ltr" id="first-password">${esc(state.first.password)}</p></section>` : ""}
    ${may() ? `<section class="card narrow"><h2>${esc(t("adm.add"))}</h2><form class="stack" data-send="add">${field("name", "up.name", 'dir="auto" maxlength="80" autocomplete="off"')}${field("email", "in.email", 'type="email" dir="ltr" maxlength="254" autocomplete="off"')}
      <div class="f"><label for="role">${esc(t("adm.role"))}</label><select id="role" data-form="role"><option value="support">${role("support")}</option><option value="admin">${role("admin")}</option></select></div>${formError()}<button id="add" class="main">${esc(t("adm.add.go"))}</button></form></section>` : ""}`;
  },
  log() {
    const { events, next, check: c } = state.data as { events: { seq: number; at: string; action: string; by: string | null; subject: string | null; detail: { role?: string | [Me["role"], Me["role"]]; country?: string | null; version?: string } }[]; next: number | null; check: { events: number; brokenAt: number | null } };
    return `${head("adm.n.log", "adm.log.sub")}
    <p class="${c.brokenAt === null ? "checked" : "alert"}">${icon(c.brokenAt === null ? "check" : "triangle-alert")}<span>${esc(c.brokenAt === null ? t("hist.intact", { n: c.events }) : t("hist.broken", { n: c.brokenAt }))}</span></p>
    <ol class="events">${events.map((e) => { const key = `adm.ev.${e.action}`, name = e.subject ? data(e.subject) : esc(t("ledger.nobody")); return `<li><b>${ltr(String(e.seq))}</b><div><strong>${t((hasMessage(key) ? key : "ev.other") as MessageKey, { name })}</strong><small>${t("ledger.named", { name: e.by ? data(e.by) : esc(t("adm.server")), date: day(e.at) })} ${ltr(`${e.at.slice(11, 16)} UTC`)}</small></div><p>${Array.isArray(e.detail.role) ? `${role(e.detail.role[0])} > ${role(e.detail.role[1])}` : e.detail.role ? role(e.detail.role as Me["role"]) : e.detail.country ? `${esc(nameOf(e.detail.country))}${e.detail.version ? ` ${ltr(e.detail.version)}` : ""}` : ""}</p></li>`; }).join("")}</ol>
    ${next ? `<button id="older" class="plainbtn" data-act="more-log">${esc(t("hist.older"))}</button>` : ""}`;
  },
  me: () => `<div class="head"><h1>${data(state.me!.name)}</h1><p>${ltr(state.me!.email)}<br>${role(state.me!.role)}</p></div><section class="card narrow"><h2>${esc(t("acct.password"))}</h2>${passwordForm("acct.current")}</section><button id="out" class="plainbtn" data-act="sign-out">${esc(t("acct.out"))}</button>`,
};
const one = () => (state.country ? `&country=${state.country}` : "");
const peopleQuery = () => `search=${encodeURIComponent(state.search)}${one()}`, requestQuery = () => `state=${state.filter.state}${one()}`;
/** The countries to choose from. They do not change while the server runs, so they are asked for once. */
async function askCodes(): Promise<void> { state.codes ??= (await api("GET", "/v1/countries")).countries.map((c: { code: string }) => c.code); }
const LOADERS: Record<View, () => Promise<any>> = {
  numbers: () => api("GET", "/admin/v1/numbers"), people: async () => { await askCodes(); return api("GET", `/admin/v1/people?${peopleQuery()}`); },
  countries: () => api("GET", "/admin/v1/countries"),
  async requests() { await askCodes(); const [r, { accountants }] = await Promise.all([api("GET", `/admin/v1/requests?${requestQuery()}`), api("GET", "/admin/v1/accountants")]); return { ...r, accountants }; },
  async accountants() { await askCodes(); return api("GET", "/admin/v1/accountants"); },
  team: () => api("GET", "/admin/v1/staff"), log: () => api("GET", "/admin/v1/log"), me: async () => ({}),
};

const app = document.getElementById("app")!;
function render(): void {
  const active = document.activeElement?.id, inside = state.me && !state.me.mustChange, locale = localeFor(state.lang, "GB");
  document.documentElement.lang = state.lang; document.documentElement.dir = locale.dir;
  document.title = inside ? `${t(`adm.n.${state.view}`)}, ${t("adm.title")}` : t("adm.title");
  app.className = inside ? "app" : "door";
  const content = () => (state.problem ? `<div class="head"><h1>${esc(t(`adm.n.${state.view}`))}</h1></div><div class="state" role="alert"><p class="alert">${icon("triangle-alert")}${esc(state.problem.code === "OFFLINE" ? t("state.offline") : state.problem.code === "INTERNAL" ? t("state.failed") : errorText(state.problem))}</p><button id="retry" class="main" data-act="retry">${esc(t("state.retry"))}</button></div>`
    : state.loading ? `<div class="head"><h1>${esc(t(`adm.n.${state.view}`))}</h1></div><div class="state" aria-busy="true"><p>${esc(t("state.loading"))}</p><span class="wait-line"></span></div>` : SCREENS[state.view]());
  app.innerHTML = inside ? `${views.top("numbers", t("adm.title"), views.side({ view: "me", label: "adm.n.me", icon: "user" }, state.view))}${views.nav(VIEWS.map((v) => ({ view: v, label: `adm.n.${v}` as const, icon: NAV_ICON[v] })), state.view === "requests" || state.view === "accountants" ? "countries" : state.view)}<main id="main" class="inner">${content()}<p class="where">${data(state.me!.name)}${state.lang === "ar" ? "،" : ","} ${role(state.me!.role)}</p></main>` : door();
  for (const el of app.querySelectorAll<HTMLInputElement>("[data-form]")) if (state.form[el.dataset.form!] !== undefined) el.value = state.form[el.dataset.form!]!;
  if (active) document.getElementById(active)?.focus({ preventScroll: true });
}
let visit = 0;
async function load(quiet = false): Promise<void> {
  const mine = ++visit;
  if (!quiet) { state.loading = true; state.problem = null; render(); }
  try { const got = await LOADERS[state.view](); if (mine !== visit) return; state.data = got; state.loading = false; } catch (e) {
    if (mine !== visit) return;
    if (left(e)) return;
    state.loading = false; state.problem = e instanceof ApiError ? e : new ApiError("INTERNAL");
  }
  render();
}
function left(e: unknown): boolean {
  if (!(e instanceof ApiError) || !["SIGN_IN", "OTHER_PERSON"].includes(e.code)) return false;
  speakFor(null);
  state.me = null; state.data = null; state.first = null; state.form = {}; state.formError = null; render();
  if (e.code === "OTHER_PERSON") void enter().catch(() => {}); // another window signed them in, so this one follows
  return true;
}
async function enter(): Promise<void> { speakFor(null); state.me = await api<Me>("GET", "/admin/v1/me"); speakFor(state.me.id); state.form = {}; state.formError = null; if (state.me.mustChange) render(); else route(); }
function route(): void {
  if (!state.me || state.me.mustChange) return render();
  const [name, code = ""] = location.hash.slice(1).split("/") as [View, string?];
  state.view = [...VIEWS, ...MORE].includes(name) ? name : "numbers"; state.country = /^[A-Z]{2}$/.test(code) ? code : "";
  if (code) state.search = "";
  state.form = { search: state.search, country: state.country, ...state.filter }; state.formError = null; state.first = null; state.done = false; state.rowError = null;
  void load(); window.scrollTo(0, 0);
}
const change = async (path: string, id: string, payload?: object) => {
  state.rowError = null;
  try { await api("POST", path, payload); } catch (e) { if (left(e)) return; state.rowError = { id, error: e as ApiError }; }
  await load(true);
};
const ACTIONS: Record<string, (v: string, el: HTMLElement) => void | Promise<void>> = {
  lang(v) { state.lang = v as Lang; localStorage.setItem("lang", v); render(); },
  retry: () => load(),
  suspend: (v) => change(`/admin/v1/people/${v}/suspend`, v), restore: (v) => change(`/admin/v1/people/${v}/restore`, v),
  role: (v, el) => change(`/admin/v1/staff/${v}`, v, { role: el.dataset.role }), disable: (v) => change(`/admin/v1/staff/${v}`, v, { disabled: true }), enable: (v) => change(`/admin/v1/staff/${v}`, v, { disabled: false }),
  async "more-people"() { const r = await api("GET", `/admin/v1/people?${peopleQuery()}&before=${state.data.next}`); state.data.people.push(...r.people); state.data.next = r.next; render(); },
  offer: (v) => change(`/admin/v1/requests/${v}/offer`, v, { accountantId: (document.getElementById(`who-${v}`) as HTMLSelectElement).value }),
  stop: (v) => change(`/admin/v1/accountants/${v}/disable`, v),
  sign: (v) => { const a = (state.data.accountants as Accountant[]).find((x) => x.id === v)!; return change(`/admin/v1/accountants/${v}/signatures`, v, { country: a.country, taxYear: a.file!.taxYear, version: a.file!.version, signedOn: toLatinDigits(state.form[`on-${v}`] || "?") }); },
  async "more-requests"() { const r = await api("GET", `/admin/v1/requests?${requestQuery()}&after=${state.data.next}`); state.data.requests.push(...r.requests); state.data.next = r.next; render(); },
  async "more-log"() { const r = await api("GET", `/admin/v1/log?before=${state.data.next}`); state.data.events.push(...r.events); state.data.next = r.next; render(); },
  async "sign-out"() {
    try { await api("DELETE", "/admin/v1/sessions"); } catch (e) { if (!(e instanceof ApiError) || !["SIGN_IN", "OTHER_PERSON"].includes(e.code)) throw new ApiError("STILL_IN"); if (e.code === "OTHER_PERSON") throw e; }
    left(new ApiError("SIGN_IN")); },
};
app.addEventListener("click", async (event) => {
  const b = (event.target as Element).closest<HTMLButtonElement>("[data-act]");
  if (!b || b.disabled) return;
  if (b.dataset.act !== "lang") b.disabled = true;
  try { await ACTIONS[b.dataset.act!]!(b.dataset.v ?? "", b); } catch (e) { if (!left(e)) { state.problem = e instanceof ApiError ? e : new ApiError("INTERNAL"); render(); } }
});
app.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (state.busy) return;
  const send = (event.target as HTMLFormElement).dataset.send!, f = state.form;
  state.busy = true; state.formError = null; state.first = null; state.done = false;
  try {
    if (send === "sign-in") { await api("POST", "/admin/v1/sessions", { email: f.email, password: f.password }); await enter(); }
    else if (send === "password") { const first = state.me!.mustChange; await api("POST", "/admin/v1/me/password", { current: f.current, password: f.fresh }); state.form = {}; if (first) await enter(); else { state.done = true; render(); } }
    else if (send === "search") { state.search = (f.search ?? "").trim(); state.country = f.country ?? ""; await load(true); }
    else if (send === "requests") { state.filter.state = f.state as "open"; state.country = f.country ?? ""; await load(true); }
    else if (send === "countries") { state.filter = { ...state.filter, level: f.level as Level, show: f.show as "all", byname: (f.byname ?? "").trim() }; render(); }
    else if (send === "accountant") { await api("POST", "/admin/v1/accountants", { name: f.name, country: f.place, licence: f.licence, issuer: f.issuer, languages: (f.languages ?? "").toLowerCase().split(/[\s,،]+/).filter(Boolean), checkedOn: toLatinDigits(f.checked ?? "") }); state.form = {}; await load(true); }
    else if (send === "add") { const r = await api("POST", "/admin/v1/staff", { email: f.email, name: f.name, role: f.role ?? "support" }); state.first = { name: f.name!, password: r.password }; state.form = {}; await load(true); }
  } catch (e) { if (send === "sign-in" || !left(e)) { state.formError = e instanceof ApiError ? e : new ApiError("INTERNAL"); render(); } } finally { state.busy = false; }
});
app.addEventListener("input", (event) => { const el = event.target as HTMLInputElement; if (el.dataset.form) state.form[el.dataset.form] = el.value; });
window.addEventListener("hashchange", route);
window.addEventListener("online", () => { if (state.problem?.code === "OFFLINE") void load(); });
enter().catch((e) => { if (e instanceof ApiError && e.code !== "SIGN_IN") state.formError = e; render(); });
