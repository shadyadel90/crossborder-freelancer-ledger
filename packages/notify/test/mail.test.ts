import assert from "node:assert/strict";
import { test } from "node:test";
import { type MailDuty, mailSettings, reminderMail, stagedMailer } from "../src/mail.ts";

const duty: MailDuty = { name: { en: "Sample return", ar: "إقرار للتجربة" }, date: "2027-01-31", confidence: "confirmed", source: { publisher: "Sample office", url: "https://tax.example/dates" } };

test("a message holds the duty, its day, the source, the way out and that it is no advice, in both languages", () => {
  const en = reminderMail("a@example.test", "en", "GB", duty), ar = reminderMail("a@example.test", "ar", "GB", duty);
  assert.equal(en.subject, "Sample return: 31 January 2027");
  assert.equal(en.text, "Sample return is due on 31 January 2027.\n\nSource: Sample office\nhttps://tax.example/dates\n\nGeneral information, not advice.\n\nTo stop these messages, open Dates in Keepside and turn email off under Reminders.\n");
  assert.match(ar.subject, /^إقرار للتجربة: 31 يناير 2027$/); assert.match(ar.text, /https:\/\/tax\.example\/dates\n[^]*معلومات عامة وليست استشارة[^]*أوقف البريد/);
  assert.match(reminderMail("a@example.test", "en", "GB", { ...duty, confidence: "unconfirmed" }).text, /Not confirmed for this year/);
  for (const m of [en, ar]) assert.doesNotMatch(m.subject + m.text, /[£$€]|example\.test|\{/);
});
test("a line break never reaches a header", () => {
  for (const c of ["\r\n", "\n", "\r", "\u2028", "\0"]) {
    assert.throws(() => reminderMail(`a@example.test${c}Bcc: b@example.test`, "en", "GB", duty), /line break/);
    assert.throws(() => reminderMail("a@example.test", "en", "GB", { ...duty, name: { en: `Sample${c}Bcc: b@example.test`, ar: "x" } }), /line break/);
  }
});
test("reminders are off until they are switched on, and an unknown setting stops the start", async () => {
  assert.deepEqual(["", "0", undefined, "1"].map((v) => mailSettings({ LEDGER_REMINDERS: v }).on), [false, false, false, true]);
  assert.throws(() => mailSettings({ LEDGER_REMINDERS: "yes" }), /LEDGER_REMINDERS is 1/); assert.throws(() => mailSettings({ LEDGER_MAIL: "smtp" }), /no way to send email yet/);
  assert.equal(mailSettings({ LEDGER_MAIL: "staged" }).mailer, stagedMailer); assert.equal(await stagedMailer.send(reminderMail("a@example.test", "en", "GB", duty), "k"), "staged");
});
