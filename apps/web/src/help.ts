import type { SuggestionOut } from "@ledger/domain/rules/browser";
import { type Lang, type LocalePack, type MessageKey, countryName } from "@ledger/i18n";
import { type Views, esc } from "@ledger/ui";

/** What the server answers on `/v1/suggestions`, `/v1/help` and, as `signed`, on `/v1/rules`. */
export interface Offered { id: string; name: string; country: string; licence: string; issuer: string; languages: string[]; checkedBy: string; checkedOn: string; sample: boolean }
export interface Help { listed: boolean; request: { id: string; language: Lang; taxYear: number; question: string; state: "open" | "offered" | "accepted"; askedAt: string; accountant: Offered | null } | null }
export interface Signed { name: string; licence: string; on: string; sample: boolean }
interface Host { lang: () => Lang; locale: () => LocalePack }

/** General information from the country's file, and the way to a person who may give advice (ADR 0036, 0037). */
export function helpViews(views: Views, host: Host) {
  const { t, icon, day, data, ltr } = views.kit, sampleMark = `<p class="alert">${icon("triangle-alert")}<span>${esc(t("help.sample"))}</span></p>`;
  const list = (codes: readonly string[]) => { const names = new Intl.DisplayNames(host.locale().tag, { type: "language" }); return new Intl.ListFormat(host.locale().tag, { type: "conjunction" }).format(codes.map((c) => names.of(c) ?? c)); };
  const facts = (rows: readonly (readonly [MessageKey, string])[]) => `<dl class="tile facts">${rows.map(([k, v]) => `<div><dt>${esc(t(k))}</dt><dd>${v}</dd></div>`).join("")}</dl>`;

  /** What still stands of the suggestions, and the way to an accountant. `write` is false for a person who may only look. */
  function tips(all: readonly SuggestionOut[], write: boolean): string {
    const left = all.filter((s) => !s.away), words = (w: { en: string; ar: string }) => data(w[host.lang()]);
    const ask = (id: string) => `<a id="${id}" class="plainbtn" href="#help">${esc(t("tip.ask"))}</a>`;
    if (!left.length) return `<section class="left-out" id="tips" tabindex="-1"><h2>${esc(t("tip.ask"))}</h2><p>${esc(t("tip.ask.why"))}</p>${write ? ask("to-help") : `<a id="to-help" class="plainbtn" href="#help">${esc(t("tip.see"))}</a>`}</section>`;
    return `<section class="left-out tips" id="tips" tabindex="-1"><h2>${esc(t("tip.title"))}</h2><div class="tile chosen"><div class="ways">${left.map((s) => `<div class="way"><p>${words(s.text)}</p>${s.ask ? `<p><strong>${words(s.ask)}</strong></p>` : ""}
      <p class="soft">${esc(t("tip.general"))} ${t("tip.source", { source: `<a href="${esc(s.source.url)}" target="_blank" rel="noopener">${data(s.source.title)}</a>` })}</p>
      ${write ? `<div class="acts">${ask(`ask-${s.id}`)}<button id="away-${esc(s.id)}" class="quiet" data-act="away" data-v="${esc(s.id)}">${esc(t("tip.away"))}</button></div>` : ""}</div>`).join("")}</div></div>
      ${write ? "" : `<a id="to-help" class="quiet" href="#help">${esc(t("tip.see"))}</a>`}</section>`;
  }

  /** A sample signature never takes away the line that nobody has checked. */
  const signature = (s: Signed | null, version: string): string | undefined => s ? `<p class="${s.sample ? "soft" : "checked"}" id="signed">${s.sample ? "" : icon("check")}<span>${t("tip.signed", { name: data(s.name), licence: ltr(s.licence), date: day(s.on, "full"), version: ltr(version) })}</span></p>${s.sample ? `${sampleMark}<p class="soft">${esc(t("tax.unchecked"))}</p>` : ""}` : undefined;

  function screen({ listed, request: r }: Help, o: { write: boolean; country: string; code: { code: string; expiresAt: string } | null; error: string }): string {
    const country = countryName(host.locale(), o.country), nobody = listed ? "" : `<p class="soft" id="nobody">${esc(t("help.nobody", { country }))}</p>`;
    const head = `${views.back("setaside", "nav.setaside")}<div class="head"><h1>${esc(t("nav.help"))}</h1></div>`;
    if (!r) return `${head}${o.write ? `<section class="card"><p>${esc(t("help.goes", { country }))}</p>${nobody}<form class="stack" data-send="help"><div class="f"><label for="question">${esc(t("help.question"))}</label><textarea id="question" data-form="question" dir="auto" rows="6" maxlength="1000" required></textarea></div>${o.error}<button id="go" class="main">${esc(t("help.send"))}</button></form></section>` : `<div class="state"><p>${esc(t("help.none"))}</p></div>`}`;
    const a = r.accountant, close = o.write ? `<button id="help-close" class="quiet" data-act="help-close">${esc(t("help.close"))}</button>` : "";
    const asked = `<section class="card" id="help-state" tabindex="-1">${facts([["help.state", `<span role="status">${esc(t(`help.state.${r.state}`))}</span>`], ["help.asked", day(r.askedAt)], ["help.year", ltr(String(r.taxYear))]])}<div><h2>${esc(t("help.question"))}</h2><p class="said">${data(r.question)}</p></div></section>`;
    const who = a ? `<section class="card"><h2>${esc(t("help.who"))}</h2>${a.sample ? sampleMark : ""}${facts([["help.name", data(a.name)], ["adm.country", esc(countryName(host.locale(), a.country))], ["help.licence", ltr(a.licence)], ["help.issuer", data(a.issuer)], ["help.languages", esc(list(a.languages))], ["help.checked", t("ledger.named", { name: data(a.checkedBy), date: day(a.checkedOn) })]])}
      ${r.state === "offered" && o.write ? `<p>${esc(t("help.means"))}</p><div class="acts"><button id="help-accept" class="main" data-act="help-accept">${esc(t("help.accept"))}</button><button id="help-decline" class="plainbtn" data-act="help-decline">${esc(t("help.decline"))}</button></div>` : ""}
      ${r.state === "accepted" && o.write ? o.code ? `<p>${t("help.code", { name: data(a.name), date: day(o.code.expiresAt) })}</p><p class="code-slip" dir="ltr" id="invitation-code" tabindex="-1">${esc(o.code.code)}</p>` : `<p class="soft">${esc(t("help.lost"))} <a href="#account">${esc(t("nav.account"))}</a></p>` : ""}</section>` : "";
    return `${head}${r.state === "open" ? nobody : ""}${who}${asked}${close}`;
  }
  return { tips, signature, screen };
}
