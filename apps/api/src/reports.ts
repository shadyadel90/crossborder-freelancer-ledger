import type { FastifyInstance } from "fastify";
import type { TenantScope } from "@ledger/ai";
import type { PoolClient } from "@ledger/db";
import {
  type Currency, DISCLAIMER, type Money, PACKS, type RulePack, calculateSetAside, isCurrency, isIsoDate, money, rateToString, reminderTimes, taxYearOf, taxYearRange, toDecimal, todayIn, upcomingDeadlines,
} from "@ledger/domain";
import type { Context } from "./context.ts";
import { moneyOut } from "./entries.ts";
import type { PgQuotaStore } from "./quota.ts";

/** Money in and out for one tax year, added up by the database. Entries that were corrected do not count. */
export async function yearTotals(db: PoolClient, pack: RulePack, taxYear: number): Promise<{ receipts: Money; expenses: Money; used: number }> {
  const { start, end } = taxYearRange(pack, taxYear);
  const rows = (await db.query("SELECT direction, sum(home_minor)::bigint AS total, count(*)::int AS n FROM effective_entries WHERE entry_date BETWEEN $1 AND $2 GROUP BY direction", [start, end])).rows;
  const of = (d: string) => money(rows.find((r) => r.direction === d)?.total ?? 0n, pack.homeCurrency);
  return { receipts: of("in"), expenses: of("out"), used: rows.reduce((n, r) => n + r.n, 0) };
}

/** Lines of the newest reading of each page that nobody has confirmed. */
const WAITING = `WITH newest AS (SELECT DISTINCT ON (document_id) * FROM extractions ORDER BY document_id, seq DESC),
  waiting AS (SELECT n.document_id, n.extraction_id, (l.place - 1)::int AS line, l.fields, d.uploaded_at FROM newest n JOIN documents d USING (tenant_id, region_id, country_code, document_id)
    CROSS JOIN LATERAL jsonb_array_elements(n.proposal->'lines') WITH ORDINALITY AS l(fields, place)
    WHERE NOT EXISTS (SELECT 1 FROM confirmations c WHERE (c.tenant_id, c.region_id, c.country_code, c.extraction_id, c.line_index) = (n.tenant_id, n.region_id, n.country_code, n.extraction_id, l.place - 1)))`;

export function reportRoutes(app: FastifyInstance, ctx: Context, quota: PgQuotaStore): void {
  const { now, session, inScope } = ctx;
  const setAsideOut = (pack: RulePack, taxYear: number, t: Awaited<ReturnType<typeof yearTotals>>) => {
    const r = calculateSetAside(pack, t.receipts, t.expenses);
    return {
      disclaimer: DISCLAIMER, rates: "ILLUSTRATIVE_NOT_OFFICIAL", pack: { id: pack.id, version: pack.version }, taxYear, currency: pack.homeCurrency, entries: t.used,
      receipts: toDecimal(r.receipts), expenses: toDecimal(r.expenses), profit: toDecimal(r.profit), setAside: toDecimal(r.total), yours: toDecimal(r.yours),
      buckets: r.buckets.map((b) => ({ id: b.bucketId, labelKey: b.labelKey, amount: toDecimal(b.amount), bands: b.bands.map((x) => ({ from: toDecimal(x.from), to: x.to && toDecimal(x.to), inBand: toDecimal(x.inBand), basisPoints: Number(x.basisPoints) })) })),
    };
  };
  const deadlinesOut = (pack: RulePack, today: string) => upcomingDeadlines(pack, today).map((d) => ({
    id: d.rule.id, labelKey: d.rule.labelKey, taxYear: d.taxYear, date: d.date, movedFrom: d.movedFrom, appliesWhen: d.rule.appliesWhen, confidence: d.rule.confidence, source: pack.citations[d.rule.citation], reminders: reminderTimes(d, pack),
  }));

  app.get<{ Querystring: { taxYear?: number } }>("/v1/set-aside", { schema: { querystring: { type: "object", properties: { taxYear: { type: "integer", minimum: 2000, maximum: 2100 } } } } }, async (request) => {
    const s = await session(request), pack = PACKS[s.country], taxYear = request.query.taxYear ?? taxYearOf(pack, todayIn(pack, now()));
    return setAsideOut(pack, taxYear, await inScope(s, (db) => yearTotals(db, pack, taxYear)));
  });

  app.get("/v1/deadlines", async (request) => {
    const s = await session(request), pack = PACKS[s.country];
    return { disclaimer: DISCLAIMER, today: todayIn(pack, now()), deadlines: deadlinesOut(pack, todayIn(pack, now())) };
  });

  /** Everything the first screen shows, in one transaction, so its figures agree with each other. */
  app.get("/v1/overview", async (request) => {
    const s = await session(request), pack = PACKS[s.country], home = pack.homeCurrency, today = todayIn(pack, now()), taxYear = taxYearOf(pack, today);
    const { start, end } = taxYearRange(pack, taxYear), first = Number(start.slice(0, 4)) * 12 + Number(start.slice(5, 7)) - 1;
    const slotOf = (date: string) => Math.min(11, Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1 - first);
    const { totals, income, waiting, marks, pages, latest, questions } = await inScope(s, async (db) => ({
      totals: await yearTotals(db, pack, taxYear),
      income: (await db.query(
        // The UK year starts on the 6th, so its first days next April share the last month.
        `SELECT currency, least(11, extract(year FROM entry_date)::int * 12 + extract(month FROM entry_date)::int - 1 - $3) AS slot, sum(amount_minor)::bigint AS original, sum(home_minor)::bigint AS home
         FROM effective_entries WHERE direction = 'in' AND entry_date BETWEEN $1 AND $2 GROUP BY 1, 2`, [start, end, first])).rows,
      waiting: (await db.query(`${WAITING} SELECT document_id, extraction_id, line, fields, count(*) OVER ()::int AS all FROM waiting ORDER BY uploaded_at, document_id, line LIMIT 5`)).rows,
      marks: (await db.query(`${WAITING} SELECT fields->>'currency' AS currency, fields->>'date' AS date, count(*)::int AS n FROM waiting WHERE fields->>'direction' = 'in' AND fields->>'date' BETWEEN $1 AND $2 GROUP BY 1, 2`, [start, today])).rows,
      pages: (await db.query(
        `SELECT count(*) FILTER (WHERE lines IS NULL)::int AS unread, count(*) FILTER (WHERE lines = 0)::int AS unreadable FROM documents d
         LEFT JOIN LATERAL (SELECT jsonb_array_length(x.proposal->'lines') AS lines FROM extractions x WHERE (x.tenant_id, x.region_id, x.country_code, x.document_id) = (d.tenant_id, d.region_id, d.country_code, d.document_id) ORDER BY x.seq DESC LIMIT 1) e ON true
         WHERE d.state = 'accepted'`)).rows[0],
      latest: (await db.query(
        `SELECT e.entry_id, e.entry_date, e.direction, e.amount_minor, e.currency, e.home_minor, f.rate_digits, f.rate_scale, f.source FROM effective_entries e JOIN fx_snapshots f USING (tenant_id, region_id, country_code, fx_id)
         WHERE f.base <> f.quote ORDER BY e.entry_date DESC, e.locked_at DESC LIMIT 4`)).rows,
      questions: (await db.query(
        `SELECT count(*)::int AS n FROM (SELECT DISTINCT ON (entry_id) entry_id, state FROM entry_checks ORDER BY entry_id, check_id DESC) k
         WHERE k.state = 'question' AND NOT EXISTS (SELECT 1 FROM ledger_entries n WHERE n.corrects_entry_id = k.entry_id)`)).rows[0].n as number,
    }));
    const rows = new Map<Currency, { original: bigint; home: bigint; byMonth: bigint[]; waiting: number[] }>();
    const row = (c: Currency) => rows.get(c) ?? rows.set(c, { original: 0n, home: 0n, byMonth: Array(12).fill(0n), waiting: Array(12).fill(0) }).get(c)!;
    for (const r of income) { const x = row(r.currency); x.original += r.original; x.home += r.home; x.byMonth[r.slot] = r.home; }
    // A waiting line only leaves a mark. Its amount is not used, because nobody has confirmed it.
    for (const m of marks) if (m.currency && isCurrency(m.currency) && isIsoDate(m.date)) row(m.currency).waiting[slotOf(m.date)]! += m.n;
    return {
      today, setAside: setAsideOut(pack, taxYear, totals), deadlines: deadlinesOut(pack, today).slice(0, 3),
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
