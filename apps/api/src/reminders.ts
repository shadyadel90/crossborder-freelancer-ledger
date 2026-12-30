import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply } from "fastify";
import type { PoolClient } from "@ledger/db";
import { todayIn } from "@ledger/domain";
import { clockOf, deadlinesOut, rulesFor, rulesOn } from "@ledger/domain/rules";
import { type Lang, localeFor, translate } from "@ledger/i18n";
import { calendarFile } from "@ledger/notify/calendar";
import { type AccountGate, FREE_TRIES } from "./accounts.ts";
import type { Context } from "./context.ts";
import { Refused, body, missing, sha256 } from "./http.ts";

export const DAYS_AHEAD = [1, 3, 7, 14, 30] as const;
const language = { enum: ["en", "ar"] }, secretKey = (secret: string) => sha256(`calendar:${secret}`);

/** The dates in a person's own calendar, and what the web app needs to remind them while it is open (ADR 0038). Email is chosen here and prepared in outbox.ts. Nothing is sent from here. */
export function reminderRoutes(app: FastifyInstance, ctx: Context, gate: AccountGate): void {
  const { now, session, inScope, keys, options } = ctx;

  const current = async (db: PoolClient) => {
    const { rows: [r] } = await db.query("SELECT (SELECT days_ahead FROM reminder_settings) AS days, coalesce((SELECT web FROM reminder_settings), false) AS web, coalesce((SELECT email FROM reminder_settings), false) AS email, (SELECT created_at FROM calendar_links WHERE ended_at IS NULL) AS made");
    return { daysAhead: r.days as number | null, web: r.web as boolean, email: r.email as boolean, emailDelivery: options.mail ?? "staged", calendar: r.made ? { madeAt: r.made as Date } : null };
  };
  app.get("/v1/reminders", async (request) => inScope(await session(request), current));
  // `email` and `language` may be left out: the phone apps of before know neither, and must not change them.
  app.put<{ Body: { daysAhead: number | null; web: boolean; email?: boolean; language?: Lang } }>("/v1/reminders", { schema: body({ daysAhead: { enum: [null, ...DAYS_AHEAD] }, web: { type: "boolean" }, email: { type: "boolean" }, language }, ["daysAhead", "web"]) }, async (request) => {
    const s = await session(request), { daysAhead, web, email = null, language: lang = null } = request.body;
    if ((web || email) && daysAhead === null) throw new Refused(422, "DAYS_NEEDED", "Say how many days ahead first");
    return inScope(s, async (db) => {
      // Without a number of days nothing is on, so email goes off with it.
      await db.query(`INSERT INTO reminder_settings AS r (tenant_id, region_id, country_code, user_id, days_ahead, web, email, language) VALUES ($1,$2,$3,$4,$5,$6,coalesce($7::boolean, false),coalesce($8::text, 'en'))
        ON CONFLICT (tenant_id, region_id, country_code, user_id) DO UPDATE SET days_ahead = excluded.days_ahead, web = excluded.web, email = excluded.days_ahead IS NOT NULL AND coalesce($7::boolean, r.email), language = coalesce($8::text, r.language)
        WHERE (r.days_ahead, r.web, r.email, r.language) IS DISTINCT FROM (excluded.days_ahead, excluded.web, excluded.days_ahead IS NOT NULL AND coalesce($7::boolean, r.email), coalesce($8::text, r.language))`, [...keys(s), s.userId, daysAhead, web, email, lang]);
      return current(db);
    });
  });

  /** The duty, its day and where that is written. No figure of the person is read for it. */
  function file(country: string, lang: Lang, daysAhead: number | null): string {
    const today = todayIn(clockOf(country), now()), locale = localeFor(lang, country), t = (key: Parameters<typeof translate>[1], values = {}) => translate(locale, key, values);
    const days = deadlinesOut(rulesOn(country, today).rules, today, (y) => rulesFor(country, y).rules).map((d) => ({
      uid: `${country.toLowerCase()}-${d.id}-${d.taxYear}@keepside`, date: d.date, title: d.name[lang], url: d.source.url,
      about: [...(d.confidence === "unconfirmed" ? [t("cal.unconfirmed")] : []), t("tip.general"), t("tip.source", { source: `${d.source.publisher}, ${d.source.url}` })].join("\n"),
    }));
    return calendarFile(days, { name: t("rem.file"), language: lang, daysAhead, now: now() });
  }
  const send = (reply: FastifyReply, text: string, headers: Record<string, string>) => reply.headers({ "content-type": "text/calendar; charset=utf-8", "x-content-type-options": "nosniff", ...headers }).serializer(String).send(text);

  app.get<{ Querystring: { language?: Lang } }>("/v1/deadlines.ics", { schema: { querystring: { type: "object", additionalProperties: false, properties: { language } } } }, async (request, reply) => {
    const s = await session(request), { daysAhead } = await inScope(s, current);
    return send(reply, file(s.country, request.query.language ?? "en", daysAhead), { "content-disposition": `attachment; filename="tax-dates-${s.country.toLowerCase()}.ics"` });
  });

  app.post<{ Body: { language: Lang } }>("/v1/calendar-link", { schema: body({ language }, ["language"]) }, async (request, reply) => {
    const s = await session(request), secret = randomBytes(32).toString("base64url");
    await inScope(s, async (db) => {
      await db.query("UPDATE calendar_links SET ended_at = now() WHERE ended_at IS NULL");
      await db.query("INSERT INTO calendar_links (tenant_id, region_id, country_code, user_id, secret_sha256, language) VALUES ($1,$2,$3,$4,$5,$6)", [...keys(s), s.userId, secretKey(secret), request.body.language]);
    });
    // Without the host: that comes from a header, and only the client knows where it found this server.
    return reply.status(201).send({ path: `/calendar/${secret}.ics` });
  });
  app.delete("/v1/calendar-link", async (request, reply) => {
    if (!(await inScope(await session(request), (db) => db.query("UPDATE calendar_links SET ended_at = now() WHERE ended_at IS NULL"))).rowCount) throw missing("calendar");
    return reply.status(204).send();
  });

  /** For a calendar program, which has no session. An address that never was and one that ended get the same answer. */
  app.get<{ Params: { file: string } }>("/calendar/:file", async (request, reply) => {
    reply.header("cache-control", "private, no-store");
    const secret = /^([A-Za-z0-9_-]{43})\.ics$/.exec(request.params.file)?.[1];
    const link = secret && (await options.app.query("SELECT country_code AS country, language, days_ahead AS days FROM app.calendar_of($1)", [secretKey(secret)])).rows[0];
    // Only misses count. Many people's calendars ask from the same few addresses of one service, and must not lock each other out.
    if (!link) { await gate.limit(`calendar:${request.ip}`, FREE_TRIES.calendar); throw missing("calendar"); }
    return send(reply, file(link.country, link.language, link.days), {});
  });
}
