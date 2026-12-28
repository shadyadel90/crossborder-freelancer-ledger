import assert from "node:assert/strict";
import { test } from "node:test";
import { calendarFile } from "../src/calendar.ts";

const options = { name: "Keepside, tax dates", language: "en", daysAhead: 7, now: new Date("2026-12-23T12:00:00.000Z") } as const;
const day = { uid: "gb-return-2025@keepside", date: "2027-01-31", title: "Send the return", about: "Source: GOV.UK", url: "https://www.gov.uk/x?a=1,2;b" };

test("a calendar line never passes 75 octets, and no Arabic letter is cut in two", () => {
  const title = "تقديم الإقرار الضريبي السنوي ودفع ما عليك للمصلحة قبل نهاية المدة ".repeat(4).trim(), text = calendarFile([{ ...day, title, about: `😀${title}` }], { ...options, language: "ar" });
  const lines = Buffer.from(text).toString("latin1").split("\r\n");
  assert.ok(lines.every((l) => l.length <= 75) && lines.some((l) => l.length >= 73)); assert.doesNotMatch(text.replaceAll("\r\n", ""), /[\r\n]/);
  for (const l of lines) assert.doesNotMatch(Buffer.from(l, "latin1").toString(), /\uFFFD/);
  const whole = text.replaceAll("\r\n ", "");
  assert.ok(whole.includes(`SUMMARY;LANGUAGE=ar:${title}\r\n`) && whole.includes(`DESCRIPTION;LANGUAGE=ar:😀${title}\r\n`));
});
test("text in a calendar is escaped, so it cannot add a line of its own", () => {
  const whole = calendarFile([{ ...day, title: "a\\b; c, d\r\nEND:VEVENT\u0007" }], options).replaceAll("\r\n ", "");
  assert.ok(whole.includes("SUMMARY;LANGUAGE=en:a\\\\b\\; c\\, d\\nEND:VEVENT\r\n")); assert.equal(whole.match(/\r\nEND:VEVENT/g)!.length, 1);
  assert.ok(whole.includes("URL:https://www.gov.uk/x?a=1,2;b\r\n"), "an address is not text");
});
test("a day has a stable id, a whole date and an alarm at nine, the days before that the person chose", () => {
  const text = calendarFile([day], options);
  for (const l of ["UID:gb-return-2025@keepside", "DTSTAMP:20261223T120000Z", "DTSTART;VALUE=DATE:20270131", "DTEND;VALUE=DATE:20270201", "TRIGGER:-P6DT15H"]) assert.ok(text.includes(`\r\n${l}\r\n`), l);
  assert.ok(calendarFile([day], { ...options, daysAhead: 1 }).includes("TRIGGER:-PT15H\r\n")); assert.doesNotMatch(calendarFile([day], { ...options, daysAhead: null }), /VALARM/);
});
test("a calendar without a date is still a calendar", () => {
  const text = calendarFile([], options);
  assert.match(text, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/); assert.match(text, /\r\nEND:VCALENDAR\r\n$/); assert.match(text, /BEGIN:VTIMEZONE/); assert.doesNotMatch(text, /VEVENT/);
});
