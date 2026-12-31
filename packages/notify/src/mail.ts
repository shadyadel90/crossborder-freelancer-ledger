import { type Lang, formatDate, localeFor, translate } from "@ledger/i18n";

/** One message, whole. It exists while it is being sent and is kept nowhere. */
export interface Mail { readonly to: string; readonly subject: string; readonly text: string; readonly language: Lang }
/**
 * What takes messages out of the outbox. `key` is the same for the same message each time, so a service that knows such keys can
 * drop a second copy. An adapter gives up within 20 seconds and throws when the message was not taken.
 */
export interface Mailer { readonly mode: "staged"; send(mail: Mail, key: string): Promise<"staged" | "sent"> }

/** The only one there is. It sends nothing. */
export const stagedMailer: Mailer = { mode: "staged", send: async () => "staged" };

/** Reads the two settings when the server starts. A word it does not know stops the start: a person who set it expects something to happen. */
export function mailSettings(env: Readonly<Record<string, string | undefined>>): { readonly on: boolean; readonly mailer: Mailer } {
  const { LEDGER_REMINDERS: on = "", LEDGER_MAIL: mail = "" } = env;
  if (!["", "0", "1"].includes(on)) throw new Error("LEDGER_REMINDERS is 1 to prepare reminders by email, or 0 to leave them off");
  if (!["", "staged"].includes(mail)) throw new Error("LEDGER_MAIL can only be staged: this server has no way to send email yet");
  return { on: on === "1", mailer: stagedMailer };
}

export interface MailDuty { readonly name: Readonly<Record<Lang, string>>; readonly date: string; readonly confidence: "confirmed" | "unconfirmed"; readonly source: { readonly publisher: string; readonly url: string } }
/** A line break in a header would start another header. */
function header(value: string): string {
  if (/[\u0000-\u001f\u007f\u0085\u2028\u2029]/.test(value)) throw new Error("A header of a message cannot hold a line break");
  return value;
}
/** The duty, its day and where that is written. It is given no amount and no name, so it can hold none. */
export function reminderMail(to: string, language: Lang, country: string, duty: MailDuty): Mail {
  const locale = localeFor(language, country), t = (key: Parameters<typeof translate>[1], values = {}) => translate(locale, key, values), title = duty.name[language], date = formatDate(locale, duty.date, "full");
  return {
    to: header(to), language, subject: header(t("mail.subject", { duty: title, date })),
    text: [t("mail.due", { duty: title, date }), ...(duty.confidence === "unconfirmed" ? [t("cal.unconfirmed")] : []), t("tip.source", { source: `${duty.source.publisher}\n${duty.source.url}` }), t("tip.general"), t("mail.stop")].join("\n\n") + "\n",
  };
}
