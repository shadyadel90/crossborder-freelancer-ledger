import { type RateDraft, type Views, esc } from "@ledger/ui";

/** What the server offers for a currency and a day (ADR 0035). `name` is the source as it is kept with the entry. */
export interface Offer { rate: string; source: "ecb" | "treasury"; name: string; day: string; quarterly: boolean; through: string | null }

/** The published rate above the fields, with where it is from. It fills them only when the person says so, and the button goes once they hold it. */
export function offerLine(views: Views, line: number, r: RateDraft, o: Offer): string {
  const { t, day, ltr } = views.kit, filled = r.rate.trim() === o.rate && r.source.trim() === o.name && r.asOf.trim() === o.day;
  const marks = [...(o.quarterly ? [esc(t("offer.quarterly"))] : []), ...(o.through ? [t("offer.through", { currency: ltr(o.through) })] : [])];
  return `<div class="rate-offer"><strong>${esc(t("offer.title"))}</strong><p>${ltr(`1 ${r.base} = ${o.rate} ${r.quote}`)}<br>${t("offer.from", { source: esc(t(`offer.${o.source}`)), date: day(o.day) })}</p>${marks.map((m) => `<p class="soft">${m}</p>`).join("")}${filled ? "" : `<div><button class="plainbtn" data-act="offer" data-v="${line}">${esc(t("offer.use"))}</button></div>`}</div>`;
}
