import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { type PublishedRate, RATE_SOURCES, type RateSource, isCurrency, isIsoDate, offerRate, todayIn } from "@ledger/domain";
import { clockOf } from "@ledger/domain/rules";
import type { Context } from "./context.ts";
import { Refused } from "./http.ts";
import { BadFeed, type Get, askSource, getFeed } from "./rate-feeds.ts";

const HOUR = 3_600_000;
/** Counts only. `failed` is a reason in our own words, never a part of what the source sent. */
export interface RatesRead { source: RateSource; added: number; skipped: number; failed?: string }

/** `LEDGER_RATES=off` keeps the server from asking anybody. */
export function ratesOn(env: { LEDGER_RATES?: string | undefined }): boolean {
  const word = env.LEDGER_RATES ?? "";
  if (!["", "on", "off"].includes(word)) throw new Error("LEDGER_RATES can only be on or off");
  return word !== "off";
}

/** Asks each source whose turn it is. Any number of servers may run this at once: the database gives the turn to one. A broken feed changes nothing. */
export async function readRates(keeper: pg.Pool, get: Get = getFeed, now: () => Date = () => new Date()): Promise<RatesRead[]> {
  const done: RatesRead[] = [];
  for (const source of Object.keys(RATE_SOURCES) as RateSource[]) {
    const turn = (await keeper.query<{ done_at: Date | null }>("SELECT done_at FROM app.rates_take($1)", [source])).rows[0];
    if (!turn) continue;
    try {
      const lately = turn.done_at !== null && now().getTime() - turn.done_at.getTime() < 36 * HOUR, { rows, skipped } = await askSource(source, get, now().toISOString().slice(0, 10), lately);
      const added = (await keeper.query("SELECT app.rates_add($1, $2::jsonb) AS n", [source, JSON.stringify(rows.map(({ quote, day, rate }) => ({ quote, day, rate })))])).rows[0].n as number;
      done.push({ source, added, skipped });
    } catch (e) { done.push({ source, added: 0, skipped: 0, failed: e instanceof BadFeed ? e.message : "not stored" }); }
  }
  return done;
}
/** Looks now and once an hour whether it is time. A source is asked once a day, and six hours after a failure. */
export function readRatesDaily(keeper: pg.Pool, tell: (result: RatesRead | Error) => void, get?: Get): () => void {
  const run = () => readRates(keeper, get).then((all) => all.forEach(tell), (e: Error) => tell(e));
  void run();
  const timer = setInterval(run, HOUR);
  timer.unref();
  return () => clearInterval(timer);
}

/** Offers a rate and never uses one: the person takes it or types their own (ADR 0035). */
export function rateRoutes(app: FastifyInstance, ctx: Context): void {
  const code = { type: "string", pattern: "^[A-Z]{3}$" };
  app.get<{ Querystring: { from: string; to: string; day: string } }>("/v1/rates", {
    schema: { querystring: { type: "object", additionalProperties: false, required: ["from", "to", "day"], properties: { from: code, to: code, day: { type: "string", maxLength: 10 } } } },
  }, async (request) => {
    const s = await ctx.session(request), { from, to, day } = request.query;
    if (!isCurrency(from) || !isCurrency(to)) throw new Refused(422, "BAD_CURRENCY", "This currency is not known here");
    if (!isIsoDate(day)) throw new Refused(422, "BAD_DATE", "Give a real date as year-month-day");
    if (day > todayIn(clockOf(s.country), ctx.now())) throw new Refused(422, "FUTURE_DATE", "This date has not come yet");
    const rows = await ctx.inScope(s, async (db) => (await db.query<PublishedRate>(
      `SELECT DISTINCT ON (source, quote, day) source, quote, day, rate::text AS rate FROM published_rates
       WHERE quote IN ($1, $2) AND day <= $3::date AND ((source = 'ecb' AND day >= $3::date - $4::int) OR (source = 'treasury' AND day >= $3::date - $5::int)) ORDER BY source, quote, day, rate_id DESC`,
      [from, to, day, RATE_SOURCES.ecb.days, RATE_SOURCES.treasury.days])).rows);
    const found = offerRate(from, to, day, rows);
    return typeof found === "string" ? { offer: null, reason: found } : { offer: found, reason: null };
  });
}
