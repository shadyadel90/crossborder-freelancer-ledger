import type pg from "pg";
import { todayIn } from "@ledger/domain";
import { clockOf, deadlinesOut, rulesFor, rulesOn } from "@ledger/domain/rules";
import type { Lang } from "@ledger/i18n";
import { type Mailer, reminderMail } from "@ledger/notify/mail";

const HOUR = 3_600_000, BATCH = 20;
/** Counts only. `again` failed this time and is tried later. */
export interface Posted { added: number; staged: number; sent: number; again: number; failed: number; dropped: number }
interface Taken { id: string; country: string; duty: string; year: number; due: string; lang: Lang; address: string; try: number }

/**
 * Prepares what is near and gives what waits to the mailer. Any number of servers may run this at once: the database adds a
 * message once and hands it to one of them, and counts the try before it is sent.
 */
export async function postReminders(keeper: pg.Pool, mailer: Mailer, now: () => Date = () => new Date()): Promise<Posted> {
  const done: Posted = { added: 0, staged: 0, sent: 0, again: 0, failed: 0, dropped: 0 };
  // The day is asked for each time: a run can pass midnight. These dates are never past ones.
  const datesOf = (country: string) => { const today = todayIn(clockOf(country), now()); return deadlinesOut(rulesOn(country, today).rules, today, (y) => rulesFor(country, y).rules).map((d) => ({ ...d, left: (Date.parse(d.date) - Date.parse(today)) / 86_400_000 })); };
  const { rows: countries } = await keeper.query<{ country: string }>("SELECT country FROM app.outbox_countries()");
  const near = countries.flatMap(({ country }) => datesOf(country).filter((d) => d.left <= 30).map((d) => ({ country, duty: d.id, year: d.taxYear, date: d.date, left: d.left })));
  if (near.length) done.added = (await keeper.query("SELECT app.outbox_fill($1::jsonb) AS n", [JSON.stringify(near)])).rows[0].n;
  for (;;) {
    const { rows } = await keeper.query<Taken>("SELECT * FROM app.outbox_take($1)", [BATCH]);
    for (const m of rows) {
      const duty = datesOf(m.country).find((d) => d.id === m.duty && d.taxYear === m.year && d.date === m.due);
      let outcome: "staged" | "sent" | "failed" | "dropped" = "dropped"; // the day has passed, or a newer rule file moved it
      // The error is not passed on: a mail service often repeats the address in it.
      if (duty) try { outcome = await mailer.send(reminderMail(m.address, m.lang, m.country, duty), m.id); } catch { outcome = "failed"; }
      const state = (await keeper.query("SELECT app.outbox_done($1, $2, $3) AS state", [m.id, m.try, outcome])).rows[0].state as "waiting" | "staged" | "sent" | "failed" | "dropped" | null;
      if (state) done[state === "waiting" ? "again" : state]++;
    }
    if (rows.length < BATCH) return done;
  }
}
/** Once now and once an hour after that. A failed run is tried again in the next hour. */
export function postHourly(keeper: pg.Pool, mailer: Mailer, tell: (result: Posted | Error) => void): () => void {
  const run = () => postReminders(keeper, mailer).then(tell, (e: Error) => tell(e));
  void run();
  const timer = setInterval(run, HOUR);
  timer.unref();
  return () => clearInterval(timer);
}
