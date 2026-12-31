import type { MessageKey } from "@ledger/i18n";
import { type Checked, type LineModel, type Views, esc } from "@ledger/ui";

/** Two payments side by side (ADR 0025). The app says that they look alike, and only the person says what they are. */
export function sameQuestion(views: Views, comma: string, l: LineModel): string | null {
  const { index: i, key, checked, same } = l, { t, amount, data, day } = views.kit;
  if (!checked || !same?.length) return null;
  const card = (title: MessageKey, x: Checked, more: readonly (readonly [string, string])[] = []) => `<h3 class="lab">${esc(t(title))}</h3>${views.facts([[esc(t("field.amount")), amount(views.signed(x.amount, x.direction))], ...views.whoWhen(x.description, x.direction, x.date), ...more])}`;
  return `<li class="line asked same"><div class="head"><h2 id="sq-${key}" tabindex="-1">${esc(t("same.title"))}</h2><p>${esc(t(l.fixes ? "same.why.fix" : "same.why"))}</p></div>
    ${card("same.new", checked)}
    ${same.map((e, n) => `${card("same.old", e, [[esc(t("same.where")), e.page === null ? esc(t("same.hand")) : data(e.page)]])}
    <div class="acts"><button id="sy-${key}-${n}" class="${same.length > 1 ? "plainbtn" : "main"}" data-act="same" data-v="${i}:${n}">${esc(t(l.fixes ? "same.yes.fix" : "same.yes"))}${same.length > 1 ? `<span class="sr">${comma} ${data(e.description)}${comma} ${day(e.date)}</span>` : ""}</button></div>`).join("")}
    <div class="acts"><button id="sn-${key}" class="plainbtn" data-act="another" data-v="${i}">${esc(t("same.no"))}</button><button id="u-${key}" class="quiet" data-act="unconfirm" data-v="${i}">${esc(t("act.edit"))}</button></div></li>`;
}
