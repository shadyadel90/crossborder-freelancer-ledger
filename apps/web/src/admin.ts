import icons from "virtual:icons";
import { microUsdToText } from "@ledger/ai";
import type { CountryCode } from "@ledger/domain";
import { type Lang, type MessageKey, formatDate, hasMessage, localeFor } from "@ledger/i18n";
import { createViews, esc, share } from "@ledger/ui";
import { ApiError, api, speakFor } from "./api.ts";

/** The panel for the people who run the service. It asks its own part of the server, which has no way to a ledger. */
const VIEWS = ["numbers", "people", "team", "log", "me"] as const;
type View = (typeof VIEWS)[number];
const NAV_ICON: Record<View, string> = { numbers: "layout-dashboard", people: "users", team: "shield", log: "list-checks", me: "user" };
interface Me { id: string; name: string; email: string; role: "admin" | "support"; mustChange: boolean }

const saved = localStorage.getItem("lang");
const state = {
  lang: (saved === "ar" || saved === "en" ? saved : navigator.language.startsWith("ar") ? "ar" : "en") as Lang,
  me: null as Me | null, view: "numbers" as View, data: null as any, problem: null as ApiError | null, loading: true, busy: false,
  form: {} as Record<string, string>, formError: null as ApiError | null, search: "", first: null as { name: string; password: string } | null, done: false, rowError: null as { id: string; error: ApiError } | null,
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

const SCREENS: Record<View, () => string> = {
  numbers() {
    const { countries, days } = state.data as { countries: { country: CountryCode; owners: number; viewers: number; suspended: number; closed: number }[]; days: { day: string; calls: number; microUsd: string; simulatedMicroUsd: string }[] };
    const calls = days.reduce((n, d) => n + d.calls, 0), most = Math.max(1, ...days.map((d) => d.calls)), simulated = days.reduce((n, d) => n + BigInt(d.simulatedMicroUsd), 0n);
    const columns = [["adm.owners", "owners"], ["adm.viewers", "viewers"], ["adm.suspended", "suspended"], ["adm.closed", "closed"]] as const;
    return `${head("adm.n.numbers", "adm.numbers.sub")}
    <section class="card"><div class="pan" tabindex="0"><table class="counts"><thead><tr><th>${esc(t("adm.country"))}</th>${columns.map(([k]) => `<th class="n">${esc(t(k))}</th>`).join("")}</tr></thead><tbody>${countries.map((c) => `<tr><th scope="row">${esc(t(`country.${c.country}`))}</th>${columns.map(([, k]) => `<td class="n">${c[k]}</td>`).join("")}</tr>`).join("")}</tbody></table></div></section>
    <section class="card"><h2>${esc(t("adm.calls"))}</h2><p class="soft">${t("adm.calls.sum", { n: calls, usd: ltr(microUsdToText(simulated)) })}</p>
      <ol class="daily">${days.map((d) => `<li title="${esc(formatDate(localeFor(state.lang, "GB"), d.day))}: ${d.calls}"><i style="height:${share(BigInt(d.calls), BigInt(most))}%"></i><span class="sr">${day(d.day)}: ${d.calls}</span></li>`).join("")}</ol>
      <p class="soft ends"><span>${day(days[0]!.day)}</span><span>${day(days.at(-1)!.day)}</span></p></section>`;
  },
  people() {
    const { people, next } = state.data as { people: { userId: string; name: string; email: string; role: "owner" | "viewer"; country: CountryCode; joinedAt: string; suspendedAt: string | null }[]; next: string | null };
    return `${head("adm.n.people", "adm.hold.why")}
    <form class="tools" data-send="search" role="search"><div class="f"><label for="search">${esc(t("adm.search"))}</label><input id="search" data-form="search" type="search" dir="auto" maxlength="80" autocomplete="off"></div><button id="find" class="plainbtn">${esc(t("adm.find"))}</button></form>
    ${people.length ? `<ul class="rows-list">${people.map((p) => `<li><div><strong>${data(p.name)}</strong><small>${ltr(p.email)}<br>${esc(t(p.role === "owner" ? "adm.owners" : "adm.viewers"))}. ${esc(t(`country.${p.country}`))}. ${t("adm.joined", { date: day(p.joinedAt) })}</small>${p.suspendedAt ? `<small class="question">${t("adm.held", { date: day(p.suspendedAt) })}</small>` : ""}${rowError(p.userId)}</div>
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
    const { events, next, check: c } = state.data as { events: { seq: number; at: string; action: string; by: string | null; subject: string | null; detail: { role?: string | [Me["role"], Me["role"]] } }[]; next: number | null; check: { events: number; brokenAt: number | null } };
    return `${head("adm.n.log", "adm.log.sub")}
    <p class="${c.brokenAt === null ? "checked" : "alert"}">${icon(c.brokenAt === null ? "check" : "triangle-alert")}<span>${esc(c.brokenAt === null ? t("hist.intact", { n: c.events }) : t("hist.broken", { n: c.brokenAt }))}</span></p>
    <ol class="events">${events.map((e) => { const key = `adm.ev.${e.action}`, name = e.subject ? data(e.subject) : esc(t("ledger.nobody")); return `<li><b>${ltr(String(e.seq))}</b><div><strong>${t((hasMessage(key) ? key : "ev.other") as MessageKey, { name })}</strong><small>${t("ledger.named", { name: e.by ? data(e.by) : esc(t("adm.server")), date: day(e.at) })} ${ltr(`${e.at.slice(11, 16)} UTC`)}</small></div><p>${Array.isArray(e.detail.role) ? `${role(e.detail.role[0])} > ${role(e.detail.role[1])}` : e.detail.role ? role(e.detail.role as Me["role"]) : ""}</p></li>`; }).join("")}</ol>
    ${next ? `<button id="older" class="plainbtn" data-act="more-log">${esc(t("hist.older"))}</button>` : ""}`;
  },
  me: () => `<div class="head"><h1>${data(state.me!.name)}</h1><p>${ltr(state.me!.email)}<br>${role(state.me!.role)}</p></div><section class="card narrow"><h2>${esc(t("acct.password"))}</h2>${passwordForm("acct.current")}</section><button id="out" class="plainbtn" data-act="sign-out">${esc(t("acct.out"))}</button>`,
};
const LOADERS: Record<View, () => Promise<any>> = {
  numbers: () => api("GET", "/admin/v1/numbers"), people: () => api("GET", `/admin/v1/people?search=${encodeURIComponent(state.search)}`), team: () => api("GET", "/admin/v1/staff"), log: () => api("GET", "/admin/v1/log"), me: async () => ({}),
};

const app = document.getElementById("app")!;
function render(): void {
  const active = document.activeElement?.id, inside = state.me && !state.me.mustChange, locale = localeFor(state.lang, "GB");
  document.documentElement.lang = state.lang; document.documentElement.dir = locale.dir;
  document.title = inside ? `${t(`adm.n.${state.view}`)}, ${t("adm.title")}` : t("adm.title");
  app.className = inside ? "app" : "door";
  const content = () => (state.problem ? `<div class="head"><h1>${esc(t(`adm.n.${state.view}`))}</h1></div><div class="state" role="alert"><p class="alert">${icon("triangle-alert")}${esc(state.problem.code === "OFFLINE" ? t("state.offline") : state.problem.code === "INTERNAL" ? t("state.failed") : errorText(state.problem))}</p><button id="retry" class="main" data-act="retry">${esc(t("state.retry"))}</button></div>`
    : state.loading ? `<div class="head"><h1>${esc(t(`adm.n.${state.view}`))}</h1></div><div class="state" aria-busy="true"><p>${esc(t("state.loading"))}</p><span class="wait-line"></span></div>` : SCREENS[state.view]());
  app.innerHTML = inside ? `<header class="top"><a class="brand" id="brand" href="#numbers">${esc(t("adm.title"))}</a>${views.langPick()}</header>${views.nav(VIEWS.map((v) => ({ view: v, label: `adm.n.${v}` as const, icon: NAV_ICON[v] })), state.view, `${data(state.me!.name)}<br>${role(state.me!.role)}`)}<main id="main">${content()}</main>` : door();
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
  const name = location.hash.slice(1) as View;
  state.view = VIEWS.includes(name) ? name : "numbers";
  state.form = { search: state.search }; state.formError = null; state.first = null; state.done = false; state.rowError = null;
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
  async "more-people"() { const r = await api("GET", `/admin/v1/people?search=${encodeURIComponent(state.search)}&before=${state.data.next}`); state.data.people.push(...r.people); state.data.next = r.next; render(); },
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
    else if (send === "search") { state.search = (f.search ?? "").trim(); await load(true); }
    else if (send === "add") { const r = await api("POST", "/admin/v1/staff", { email: f.email, name: f.name, role: f.role ?? "support" }); state.first = { name: f.name!, password: r.password }; state.form = {}; await load(true); }
  } catch (e) { if (send === "sign-in" || !left(e)) { state.formError = e instanceof ApiError ? e : new ApiError("INTERNAL"); render(); } } finally { state.busy = false; }
});
app.addEventListener("input", (event) => { const el = event.target as HTMLInputElement; if (el.dataset.form) state.form[el.dataset.form] = el.value; });
window.addEventListener("hashchange", route);
window.addEventListener("online", () => { if (state.problem?.code === "OFFLINE") void load(); });
enter().catch((e) => { if (e instanceof ApiError && e.code !== "SIGN_IN") state.formError = e; render(); });
