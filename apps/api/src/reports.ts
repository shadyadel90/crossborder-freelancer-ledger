import type { FastifyInstance } from "fastify";
import type { TenantScope } from "@ledger/ai";
import {
  type Currency, DISCLAIMER, isCurrency, isIsoDate, money, rateToString, taxYearRange, toDecimal, todayIn,
} from "@ledger/domain";
import { countryOf } from "@ledger/domain/countries";
import { clockOf, deadlinesOut, rulesFor, rulesOn } from "@ledger/domain/rules";
import type { Context } from "./context.ts";
import { moneyOut } from "./entries.ts";
import type { PgQuotaStore } from "./quota.ts";
import { taxYearQuery } from "./rules.ts";
import { readYear, yearOut } from "./tax-year.ts";

/** Lines of the newest reading of each page that nobody has confirmed. Pages with nothing left to do are not opened. */
const WAITING = `WITH waiting AS (SELECT d.document_id, x.extraction_id, (l.place - 1)::int AS line, l.fields, d.uploaded_at FROM documents d
    JOIN extractions x ON (x.tenant_id, x.region_id, x.country_code, x.extraction_id) = (d.tenant_id, d.region_id, d.country_code, d.reading_id)
    CROSS JOIN LATERAL jsonb_array_elements(x.proposal->'lines') WITH ORDINALITY AS l(fields, place)
    WHERE d.lines_done < d.lines AND (d.lines_done = 0 OR NOT EXISTS (SELECT 1 FROM confirmations c WHERE (c.tenant_id, c.region_id, c.country_code, c.extraction_id, c.line_index) = (x.tenant_id, x.region_id, x.country_code, x.extraction_id, l.place - 1))
      AND NOT EXISTS (SELECT 1 FROM payment_repeats p WHERE (p.tenant_id, p.region_id, p.country_code, p.extraction_id, p.line_index) = (x.tenant_id, x.region_id, x.country_code, x.extraction_id, l.place - 1))))`;

export function reportRoutes(app: FastifyInstance, ctx: Context, quota: PgQuotaStore): void {
  const { now, session, inScope } = ctx;
  const dates = (country: string, today: string) => deadlinesOut(rulesOn(country, today).rules, today, (y) => rulesFor(country, y).rules);

  app.get<{ Querystring: { taxYear?: number } }>("/v1/set-aside", taxYearQuery, async (request) => {
    const s = await session(request), taxYear = request.query.taxYear ?? rulesOn(s.country, todayIn(clockOf(s.country), now())).taxYear;
    return yearOut(await inScope(s, (db) => readYear(db, s.country, taxYear)));
  });

  app.get("/v1/deadlines", async (request) => {
    const { country } = await session(request), today = todayIn(clockOf(country), now()), { rules } = rulesOn(country, today);
    return { disclaimer: DISCLAIMER, today, level: rules.level, taxYearStart: rules.taxYearStart, deadlines: dates(country, today) };
  });

  /** Everything the first screen shows, in one transaction, so its figures agree with each other. */
  app.get("/v1/overview", async (request) => {
    const s = await session(request), home = countryOf(s.country).currency, today = todayIn(clockOf(s.country), now()), { rules, taxYear } = rulesOn(s.country, today);
    const { start, end } = taxYearRange(rules, taxYear), first = Number(start.slice(0, 4)) * 12 + Number(start.slice(5, 7)) - 1;
    const slotOf = (date: string) => Math.min(11, Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 - first);
    const { year, income, waiting, marks, pages, latest, questions } = await inScope(s, async (db) => ({
      year: await readYear(db, s.country, taxYear),
      income: (await db.query(
        // The UK year starts on the 6th, so its first days next April share the last month.
        `SELECT currency, least(11, extract(year FROM entry_date)::int * 12 + extract(month FROM entry_date)::int - 1 - $3) AS slot, sum(amount_minor)::bigint AS original, sum(home_minor)::bigint AS home
         FROM effective_entries WHERE direction = 'in' AND entry_date BETWEEN $1 AND $2 GROUP BY 1, 2`, [start, end, first])).rows,
      waiting: (await db.query(`${WAITING} SELECT document_id, extraction_id, line, fields, count(*) OVER ()::int AS all FROM waiting ORDER BY uploaded_at, document_id, line LIMIT 5`)).rows,
      marks: (await db.query(`${WAITING} SELECT fields->>'currency' AS currency, fields->>'date' AS date, count(*)::int AS n FROM waiting WHERE fields->>'direction' = 'in' AND fields->>'date' BETWEEN $1 AND $2 GROUP BY 1, 2`, [start, today])).rows,
      pages: (await db.query(
        `SELECT count(*) FILTER (WHERE lines IS NULL)::int AS unread, count(*) FILTER (WHERE lines = 0)::int AS unreadable FROM documents d
         WHERE d.state = 'accepted'`)).rows[0],
      latest: (await db.query(
        `SELECT e.entry_id, e.entry_date, e.direction, e.amount_minor, e.currency, e.home_minor, f.rate_digits, f.rate_scale, f.source FROM effective_entries e JOIN fx_snapshots f USING (tenant_id, region_id, country_code, fx_id)
         WHERE f.base <> f.quote ORDER BY e.entry_date DESC, e.locked_at DESC LIMIT 4`)).rows,
      questions: (await db.query(
        `SELECT count(*)::int AS n FROM (SELECT DISTINCT ON (entry_id) entry_id, state FROM entry_checks ORDER BY entry_id, check_id DESC) k
         WHERE k.state = 'question' AND NOT EXISTS (SELECT 1 FROM ledger_entries n WHERE n.corrects_entry_id = k.entry_id) AND NOT EXISTS (SELECT 1 FROM entry_voids v WHERE v.entry_id = k.entry_id)`)).rows[0].n as number,
    }));
    const rows = new Map<Currency, { original: bigint; home: bigint; byMonth: bigint[]; waiting: number[] }>();
    const row = (c: Currency) => rows.get(c) ?? rows.set(c, { original: 0n, home: 0n, byMonth: Array(12).fill(0n), waiting: Array(12).fill(0) }).get(c)!;
    for (const r of income) { const x = row(r.currency); x.original += r.original; x.home += r.home; x.byMonth[r.slot] = r.home; }
    // A waiting line only leaves a mark. Its amount is not used, because nobody has confirmed it.
    for (const m of marks) if (m.currency && isCurrency(m.currency) && isIsoDate(m.date)) row(m.currency).waiting[slotOf(m.date)]! += m.n;
    return {
      today, setAside: yearOut(year), deadlines: dates(s.country, today).slice(0, 3),
      waiting: { count: waiting[0]?.all ?? 0, lines: waiting.map((w) => ({ documentId: w.document_id, extractionId: w.extraction_id, line: w.line, fields: pickFields(w.fields) })) },
      pages, questions,
      income: {
        months: Array.from({ length: 12 }, (_, i) => `${Math.floor((first + i) / 12)}-${String(((first + i) % 12) + 1).padStart(2, "0")}-01`),
        rows: [...rows].sort(([a, x], [b, y]) => (x.home === y.home ? a.localeCompare(b) : x.home > y.home ? -1 : 1))
          .map(([currency, r]) => ({ currency, original: toDecimal(money(r.original, currency)), home: toDecimal(money(r.home, home)), byMonth: r.byMonth.map((m) => toDecimal(money(m, home))), waiting: r.waiting })),
      },
      conversions: latest.map((r) => ({ entryId: r.entry_id, date: r.entry_date, direction: r.direction, amount: moneyOut(money(r.amount_minor, r.currency)), home: moneyOut(money(r.home_minor, home)), rate: rateToString({ rateDigits: r.rate_digits, rateScale: r.rate_scale }), source: r.source })),
    };
  });

  app.get("/v1/usage", async (request) => {
    const s = await session(request);
    return { day: now().toISOString().slice(0, 10), ...(await quota.read({ ...s.scope, countryCode: s.country } as TenantScope)) };
  });

  /** The history of the workspace, newest first. Names are looked up now, because the events only hold ids. */
  app.get<{ Querystring: { before?: number } }>("/v1/audit", { schema: { querystring: { type: "object", additionalProperties: false, properties: { before: { type: "integer", minimum: 1 } } } } }, async (request) => {
    const s = await session(request);
    const rows = await inScope(s, async (db) => (await db.query(
      `SELECT a.seq::int AS seq, a.at, a.action, a.subject_id AS "subjectId", a.actor_kind AS "actorKind", u.display_name AS by, a.assisted_by AS "assistedBy", a.detail, encode(a.sha256, 'hex') AS sha256
       FROM audit_log a LEFT JOIN users u ON (u.tenant_id, u.region_id, u.country_code, u.user_id) = (a.tenant_id, a.region_id, a.country_code, a.human_id)
       WHERE a.seq < $1 ORDER BY a.seq DESC LIMIT 51`, [request.query.before ?? 2 ** 31 - 1])).rows);
    return { events: rows.slice(0, 50), next: rows.length > 50 ? rows[49].seq as number : null };
  });
  /** Recomputes every hash. The last one is worth keeping elsewhere: with it, a history cut short can be recognised. */
  app.get("/v1/audit/check", async (request) => {
    const s = await session(request), r = await inScope(s, async (db) => (await db.query("SELECT events::int AS events, broken_at::int AS broken, encode(head, 'hex') AS head FROM app.verify_audit()")).rows[0]);
    return { events: r.events as number, intact: r.broken === null, brokenAt: r.broken as number | null, last: r.head as string | null };
  });
}
const pickFields = ({ date, description, direction, amount, currency }: Record<string, unknown>) => ({ date, description, direction, amount, currency });
