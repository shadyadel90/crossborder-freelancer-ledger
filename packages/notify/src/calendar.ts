/** A calendar file (RFC 5545) of days that are due. It knows nothing of money or people: whoever calls it passes the words. */
export interface CalendarDay {
  /** The same for the same duty each time, so a calendar moves the day it has and adds no second one. */
  readonly uid: string;
  /** YYYY-MM-DD */
  readonly date: string;
  readonly title: string;
  readonly about: string;
  readonly url: string;
}
export interface CalendarOptions { readonly name: string; readonly language: string; /** An alarm this many days before, at nine in the morning. */ readonly daysAhead: number | null; readonly now: Date }

const escape = (s: string) => s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").replace(/[\\;,]/g, "\\$&").replace(/\n/g, "\\n");
/** At most 75 octets to a line. The space that starts a continued line is one of them, and no character is cut in two. */
function fold(line: string): string {
  let out = "", room = 75;
  for (const c of line) {
    const size = Buffer.byteLength(c);
    if (size > room) { out += "\r\n "; room = 74; }
    out += c; room -= size;
  }
  return out;
}
const compact = (date: string) => date.replaceAll("-", "");
const dayAfter = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

export function calendarFile(days: readonly CalendarDay[], { name, language, daysAhead, now }: CalendarOptions): string {
  const stamp = `${now.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
  const alarm = (title: string) => (daysAhead === null ? [] : ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escape(title)}`, `TRIGGER:-P${daysAhead > 1 ? `${daysAhead - 1}D` : ""}T15H`, "END:VALARM"]);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Keepside//Tax dates//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME;LANGUAGE=${language}:${escape(name)}`, "REFRESH-INTERVAL;VALUE=DURATION:P1D", "X-PUBLISHED-TTL:P1D",
    // A calendar must have one part at least. A clock is one that shows nothing.
    ...(days.length ? [] : ["BEGIN:VTIMEZONE", "TZID:UTC", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0000", "TZOFFSETTO:+0000", "END:STANDARD", "END:VTIMEZONE"]),
    ...days.flatMap((d) => [
      "BEGIN:VEVENT", `UID:${escape(d.uid)}`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${compact(d.date)}`, `DTEND;VALUE=DATE:${compact(dayAfter(d.date))}`,
      `SUMMARY;LANGUAGE=${language}:${escape(d.title)}`, `DESCRIPTION;LANGUAGE=${language}:${escape(d.about)}`, `URL:${d.url.replace(/[\u0000-\u0020]/g, "")}`, "TRANSP:TRANSPARENT", ...alarm(d.title), "END:VEVENT",
    ]),
    "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}
