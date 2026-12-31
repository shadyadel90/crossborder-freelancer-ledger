import type { DeadlineOut } from "@ledger/domain/rules/browser";
import { type Lang, type LocalePack, plural } from "@ledger/i18n";
import { type Views, esc } from "@ledger/ui";

/** What the server answers on `/v1/reminders`. */
export interface Reminders { daysAhead: number | null; web: boolean; email: boolean; emailDelivery: "staged"; calendar: { madeAt: string } | null }
type Due = Pick<DeadlineOut, "id" | "name" | "date">;

/** What falls inside the days a person chose, today and the last day included. */
export const dueIn = <D extends { date: string }>(dates: readonly D[], today: string, days: number | null): D[] =>
  days === null ? [] : dates.filter((d) => d.date >= today && (Date.parse(d.date) - Date.parse(today)) / 86_400_000 <= days);

const allowed = () => typeof Notification !== "undefined" && Notification.permission === "granted";
/** One notice for each duty, date and day. This browser remembers those of today, and no others. */
export function tellOnce(who: string, today: string, due: readonly Due[], words: (d: Due) => NotificationOptions & { title: string }): void {
  if (!allowed()) return;
  const key = `told.${who}`, told = (localStorage.getItem(key) ?? "").split(" ").filter((x) => x.startsWith(`${today}/`));
  for (const d of due) {
    const mark = `${today}/${d.date}/${d.id}`;
    if (told.includes(mark)) continue;
    const { title, ...rest } = words(d);
    // Some browsers on phones have the permission and refuse this way of showing it. Then nothing was told.
    try { new Notification(title, { ...rest, tag: mark }); told.push(mark); } catch { break; }
  }
  localStorage.setItem(key, told.join(" "));
}

export function remindViews(views: Views, host: { lang: () => Lang; locale: () => LocalePack }) {
  const { t, icon, day, data } = views.kit;
  /** The quiet line on Home. */
  function line(d: { today: string; deadlines: readonly Due[]; reminders: Reminders } | null): { title: string; small: string } | null {
    const due = d ? dueIn(d.deadlines, d.today, d.reminders.daysAhead) : [], first = due[0];
    return first ? { title: t("rem.due", { n: due.length }), small: `${data(first.name[host.lang()])}${host.lang() === "ar" ? "،" : ","} ${esc(views.daysLeft(first, d!.today))}` } : null;
  }
  const button = (act: string, label: Parameters<typeof t>[0], cls = "plainbtn") => `<button id="${act}" class="${cls}" data-act="${act}">${esc(t(label))}</button>`;

  function web(r: Reminders): string {
    if (r.daysAhead === null) return `<p class="soft">${esc(t("rem.web.first"))}</p>`;
    if (typeof Notification === "undefined" || Notification.permission === "denied") return `<p class="soft" id="web-denied">${esc(t("rem.web.no"))}</p>${r.web ? button("web-off", "rem.web.off") : ""}`;
    return r.web && allowed() ? `<p class="checked">${icon("check")}<span>${esc(t("rem.web.is"))}</span></p>${button("web-off", "rem.web.off")}` : button("web-on", "rem.web.on");
  }
  function email(r: Reminders): string {
    if (r.daysAhead === null) return `<p class="soft">${esc(t("rem.web.first"))}</p>`;
    return r.email ? `<p class="checked">${icon("check")}<span>${esc(t("rem.email.is"))}</span></p>${button("email-off", "rem.email.off")}` : button("email-on", "rem.email.on");
  }
  /** `address` is there from the moment it was made until the person leaves the screen. */
  function part(r: Reminders, address: { url: string; copied: boolean } | null): string {
    const days = [1, 3, 7, 14, 30].map((n) => `<option value="${n}" ${r.daysAhead === n ? "selected" : ""}>${esc(t(`rem.d.${plural(host.locale(), n)}`, { n }))}</option>`).join("");
    const link = address ? `<p>${esc(t("rem.shown"))}</p><p class="code-slip" dir="ltr" id="calendar-address" tabindex="-1">${esc(address.url)}</p><div class="acts">${button("link-copy", address.copied ? "code.copied" : "rem.copy", "main")}${button("link-end", "rem.end", "quiet")}</div>`
      : r.calendar ? `<p class="soft">${t("rem.again.why", { date: day(r.calendar.madeAt.slice(0, 10)) })}</p><div class="acts">${button("link-make", "rem.again")}${button("link-end", "rem.end", "quiet")}</div>` : button("link-make", "rem.make");
    return `<section class="left-out" id="reminders"><h2>${esc(t("rem.title"))}</h2><div class="tile chosen"><div class="ways">
      <div class="way"><div class="f"><label for="days-ahead">${esc(t("rem.days"))}</label><select id="days-ahead"><option value="">${esc(t("rem.off"))}</option>${days}</select></div>${button("days-save", "rem.save")}</div>
      <div class="way"><h3>${esc(t("rem.calendar"))}</h3><p class="soft">${esc(t("rem.calendar.why"))}</p><a id="dates-file" class="plainbtn" href="/v1/deadlines.ics?language=${host.lang()}" download>${esc(t("rem.download"))}</a>${link}</div>
      <div class="way"><h3>${esc(t("rem.web"))}</h3><p class="soft">${esc(t("rem.web.why"))}</p>${web(r)}</div>
      <div class="way" id="by-email"><h3>${esc(t("rem.email"))}</h3><p class="soft">${esc(t("rem.email.staged"))}</p>${email(r)}</div></div></div></section>`;
  }
  return { line, part };
}
