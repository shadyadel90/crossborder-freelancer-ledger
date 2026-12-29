import type { FastifyInstance } from "fastify";
import type { Extraction } from "@ledger/ai";
import type { PoolClient } from "@ledger/db";
import {
  type ConfirmedFields, type Currency, DISCLAIMER, type FxSnapshot, type LockedEntry, type ProposedFields, confirmFields, identitySnapshot,
  isIsoDate, lockEntry, money, parseRate, rateToString, subtract, toDecimal, todayIn, zero,
} from "@ledger/domain";
import { countryOf } from "@ledger/domain/countries";
import { clockOf, figureOf, rulesOn, versionOf } from "@ledger/domain/rules";
import type { Context, Session } from "./context.ts";
import { Refused, body, id, missing, params, text } from "./http.ts";
import { type TaxYear, readYear } from "./tax-year.ts";

export const moneyOut = (m: { minor: bigint; currency: Currency }) => ({ amount: toDecimal(m), currency: m.currency });
interface Rate { rate: string; source: string; asOf: string; reason?: string }
type Snapshot = FxSnapshot & { reason?: string | null };
const PAGE_SIZE = 50;

const field = (maxLength: number) => ({ type: ["string", "null"], maxLength });
const FIELDS = { date: field(10), description: { type: "string", maxLength: 500 }, direction: { enum: ["in", "out", null] }, amount: field(24), currency: field(3) };
const RATE = { rate: { type: "object", additionalProperties: false, required: ["rate", "source", "asOf"], properties: { rate: text(20), source: text(80), asOf: text(10, 10), reason: { type: "string", maxLength: 200 } } } };
const withFields = body({ ...FIELDS, ...RATE }, Object.keys(FIELDS));

/**
 * Every way into the ledger is here. Each one takes the fields a signed-in person sent, never a
 * proposal on its own, and does the confirmation, the rate and the entry in one transaction.
 */
export function entryRoutes(app: FastifyInstance, ctx: Context): void {
  const { now, session, owner, keys, inScope, human } = ctx;
  const stamp = (s: Session) => ({ id: "", at: now().toISOString(), today: todayIn(clockOf(s.country), now()) });

  function snapshot(s: Session, c: ConfirmedFields, given?: Rate): Snapshot {
    const home = countryOf(s.country).currency, at = now().toISOString();
    if (c.amount.currency === home) return identitySnapshot(home, at);
    if (!given) throw new Refused(422, "RATE_NEEDED", `Give a rate from ${c.amount.currency} to ${home}`);
    if (!isIsoDate(given.asOf) || given.asOf > stamp(s).today) throw new Refused(422, "BAD_RATE_DATE", "Give the day the rate applied to");
    const source = given.source.trim();
    if (!source) throw new Refused(422, "RATE_SOURCE", "Say where the rate comes from");
    let parsed: ReturnType<typeof parseRate>;
    try { parsed = parseRate(given.rate); } catch { throw new Refused(422, "BAD_RATE", "Give the rate in digits, above zero"); }
    return { id: "", base: c.amount.currency, quote: home, ...parsed, source, isSample: source.toUpperCase() === "SAMPLE", asOf: `${given.asOf}T00:00:00.000Z`, capturedAt: at, reason: given.reason?.trim() || null };
  }

  /** The one place that writes an entry. `fx` with an id is a rate already stored, which a correction keeps. */
  async function write(db: PoolClient, s: Session, c: ConfirmedFields, fx: Snapshot, from: { extractionId: string; line: number } | null, corrects: string | null, key?: string): Promise<LockedEntry> {
    const confirmation = (await db.query(
      `INSERT INTO confirmations (tenant_id, region_id, country_code, extraction_id, line_index, confirmed_by, entry_date, description, direction, amount_minor, currency, edited_fields, confirmation_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,coalesce($13::uuid, gen_random_uuid())) RETURNING confirmation_id`,
      [...keys(s), from?.extractionId ?? null, from?.line ?? null, s.userId, c.date, c.description, c.direction, c.amount.minor, c.amount.currency, from ? c.edited : [], key ?? null])).rows[0].confirmation_id as string;
    const fxId = fx.id && !fx.id.startsWith("identity-") ? fx.id : (await db.query(
      `INSERT INTO fx_snapshots (tenant_id, region_id, country_code, base, quote, rate_digits, rate_scale, source, is_sample, as_of, reason)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING fx_id`,
      [...keys(s), fx.base, fx.quote, fx.rateDigits, fx.rateScale, fx.source, fx.isSample, fx.asOf, fx.reason ?? null])).rows[0].fx_id as string;
    const entry = lockEntry(human(s), { ...c, confirmationId: confirmation }, fx, { id: "", at: now().toISOString() }, corrects);
    const entryId = (await db.query(
      `INSERT INTO ledger_entries (tenant_id, region_id, country_code, confirmation_id, fx_id, home_minor, home_currency, corrects_entry_id, locked_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING entry_id`,
      [...keys(s), confirmation, fxId, entry.home.minor, entry.home.currency, corrects, s.userId])).rows[0].entry_id as string;
    // A country without rules has no version to write down.
    const { rules, taxYear } = rulesOn(s.country, c.date);
    if (rules.level !== "basic") await db.query("SELECT app.note_rules($1, $2)", [versionOf(rules), taxYear]);
    return { ...entry, entryId };
  }
  const locked = (e: LockedEntry) => ({ entryId: e.entryId, amount: moneyOut(e.amount), home: moneyOut(e.home), rate: rateToString(e.fx), edited: e.edited });

  type Sent = ProposedFields & { rate?: Rate };
  app.post<{ Params: { id: string; line: number }; Body: Sent }>("/v1/extractions/:id/lines/:line/lock", { schema: { ...params("id", "line"), ...withFields } }, async (request, reply) => {
    const s = await owner(request), { rate, ...fields } = request.body, { id: extractionId, line } = request.params;
    const entry = await inScope(s, async (db) => {
      const row = (await db.query("SELECT proposal FROM extractions WHERE extraction_id = $1", [extractionId])).rows[0];
      const proposed = (row?.proposal as Extraction | undefined)?.lines[line];
      if (!proposed) throw missing("proposed line");
      const c = confirmFields(human(s), proposed, fields, stamp(s));
      return write(db, s, c, snapshot(s, c, rate), { extractionId, line }, null);
    });
    return reply.status(201).send(locked(entry));
  });

  /** For a page nothing could be read from, or money that never had a page. The client makes up `key`, so sending again after a lost answer is refused as done. */
  app.post<{ Body: Sent & { key?: string } }>("/v1/entries", { schema: body({ ...FIELDS, ...RATE, key: id }, Object.keys(FIELDS)) }, async (request, reply) => {
    const s = await owner(request), { rate, key, ...fields } = request.body;
    const c = confirmFields(human(s), fields, fields, stamp(s));
    return reply.status(201).send(locked(await inScope(s, (db) => write(db, s, c, snapshot(s, c, rate), null, null, key))));
  });

  /** Sends only what was wrong. The rate belongs to the currency and the day, so it stays when neither changes, and is asked for again when one does. */
  app.post<{ Params: { id: string }; Body: Partial<Sent> }>("/v1/entries/:id/correct", { schema: { ...params("id"), body: { ...withFields.body, required: [], minProperties: 1 } } }, async (request, reply) => {
    const s = await owner(request), { rate, ...sent } = request.body;
    const entry = await inScope(s, async (db) => {
      await db.query("SELECT app.entry_lock($1)", [request.params.id]);
      const old = (await db.query(
        `SELECT c.entry_date, c.description, c.direction, c.amount_minor, c.currency, f.* FROM ledger_entries e JOIN confirmations c USING (tenant_id, region_id, country_code, confirmation_id)
         JOIN fx_snapshots f USING (tenant_id, region_id, country_code, fx_id) WHERE e.entry_id = $1`, [request.params.id])).rows[0];
      if (!old) throw missing("entry");
      const fields = { date: old.entry_date, description: old.description, direction: old.direction, amount: toDecimal(money(old.amount_minor, old.currency)), currency: old.currency, ...sent };
      const c = confirmFields(human(s), fields, fields, stamp(s));
      const keeps = !rate && c.date === old.entry_date && c.amount.currency === old.currency;
      return write(db, s, c, keeps ? fxOf(old) : snapshot(s, c, rate), null, request.params.id);
    }).catch((e: { code?: string }) => { throw e.code === "23505" ? new Refused(409, "ALREADY_CORRECTED", "Correct the newest version of this entry") : e; });
    return reply.status(201).send(locked(entry));
  });

  /** For an entry that should not be there at all, such as one typed twice. It stays in the list with the reason, and stops counting. */
  app.post<{ Params: { id: string }; Body: { reason: string } }>("/v1/entries/:id/void", { schema: { ...params("id"), ...body({ reason: text(200) }, ["reason"]) } }, async (request, reply) => {
    const s = await owner(request), reason = request.body.reason.trim();
    if (!reason) throw new Refused(422, "REASON_NEEDED", "Say why this entry should not count");
    const at = await inScope(s, async (db) => {
      await db.query("SELECT app.entry_lock($1)", [request.params.id]);
      if (!(await db.query("SELECT 1 FROM ledger_entries WHERE entry_id = $1", [request.params.id])).rowCount) throw missing("entry");
      return (await db.query("INSERT INTO entry_voids (tenant_id, region_id, country_code, entry_id, reason, voided_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING voided_at",
        [...keys(s), request.params.id, reason, s.userId])).rows[0].voided_at as Date;
    }).catch((e: { code?: string }) => { throw e.code === "23505" ? new Refused(409, "ALREADY_VOIDED", "This entry was voided already") : e; });
    return reply.status(201).send({ entryId: request.params.id, voided: { reason, at } });
  });

  /** What locking these fields would do. Nothing is stored. The phone shows it, so it never does money arithmetic itself. */
  app.post<{ Body: Sent }>("/v1/preview", { schema: withFields }, async (request) => {
    const s = await session(request), { rate, ...fields } = request.body, home = countryOf(s.country).currency;
    const c = confirmFields(human(s), fields, fields, stamp(s));
    const entry = lockEntry(human(s), c, snapshot(s, c, rate), stamp(s));
    const { taxYear } = rulesOn(s.country, entry.date), fx = entry.fx;
    const before = await inScope(s, async (db) => {
      // Asked here so that the person hears of it before they lock. The database asks again when they do.
      if (rate && fx.base !== fx.quote && !rate.reason?.trim()) {
        const last = (await db.query("SELECT rate_digits, rate_scale FROM fx_snapshots WHERE base = $1 AND as_of = $2 ORDER BY captured_at DESC, fx_id LIMIT 1", [fx.base, fx.asOf])).rows[0];
        if (last && last.rate_digits * 10n ** BigInt(fx.rateScale) !== fx.rateDigits * 10n ** BigInt(last.rate_scale)) throw rateReason();
      }
      return readYear(db, s.country, taxYear);
    });
    const key = entry.direction === "in" ? "receipts" : "expenses";
    const after = { ...before.totals, [key]: money(before.totals[key].minor + entry.home.minor, home) };
    const figure = (t: TaxYear["totals"]) => figureOf(before.rules, before.choice, t.receipts, t.expenses), was = figure(before.totals).worked, is = figure(after);
    return {
      ...locked(entry), entryId: undefined, disclaimer: DISCLAIMER, taxYear, level: before.rules.level, figure: is.worked !== null, why: is.why,
      setAside: moneyOut(is.worked?.total ?? zero(home)), change: moneyOut(is.worked && was ? subtract(is.worked.total, was.total) : zero(home)), // the phones need a number here, and `figure` says whether it means anything
    };
  });

  const COLUMNS = `e.entry_id, e.entry_date, c.description, e.direction, e.amount_minor, e.currency, c.confirmed_at, c.edited_fields, e.home_minor, e.home_currency, e.corrects_entry_id, e.locked_at,
    e.locked_at::text AS locked_text, f.fx_id, f.base, f.quote, f.rate_digits, f.rate_scale, f.source, f.is_sample, f.as_of, f.captured_at, f.reason, x.provider, k.state AS check_state, k.note AS check_note, k.checked_at, k.checked_by_name,
    (SELECT display_name FROM users u WHERE (u.tenant_id, u.region_id, u.country_code, u.user_id) = (c.tenant_id, c.region_id, c.country_code, c.confirmed_by)) AS confirmed_by_name,
    EXISTS (SELECT 1 FROM ledger_entries n WHERE n.corrects_entry_id IS NOT NULL AND (n.tenant_id, n.region_id, n.country_code, n.corrects_entry_id) = (e.tenant_id, e.region_id, e.country_code, e.entry_id)) AS replaced,
    z.reason AS void_reason, z.voided_at, (SELECT display_name FROM users u WHERE (u.tenant_id, u.region_id, u.country_code, u.user_id) = (z.tenant_id, z.region_id, z.country_code, z.voided_by)) AS voided_by_name`;
  const FROM = `FROM ledger_entries e JOIN confirmations c USING (tenant_id, region_id, country_code, confirmation_id) JOIN fx_snapshots f USING (tenant_id, region_id, country_code, fx_id)
    LEFT JOIN extractions x USING (tenant_id, region_id, country_code, extraction_id)
    LEFT JOIN entry_voids z ON (z.tenant_id, z.region_id, z.country_code, z.entry_id) = (e.tenant_id, e.region_id, e.country_code, e.entry_id)
    LEFT JOIN LATERAL (SELECT q.state, q.note, q.checked_at, u.display_name AS checked_by_name FROM entry_checks q JOIN users u ON (u.tenant_id, u.region_id, u.country_code, u.user_id) = (q.tenant_id, q.region_id, q.country_code, q.checked_by)
      WHERE (q.tenant_id, q.region_id, q.country_code, q.entry_id) = (e.tenant_id, e.region_id, e.country_code, e.entry_id) ORDER BY q.check_id DESC LIMIT 1) k ON true`;

  /** Newest first, a page at a time, with what each entry was replaced by or replaces. */
  app.get<{ Querystring: { before?: string } }>("/v1/entries", {
    schema: { querystring: { type: "object", additionalProperties: false, properties: { before: text(200) } } },
  }, async (request) => {
    const s = await session(request), at = request.query.before ? cursorIn(request.query.before) : null;
    const rows = await inScope(s, async (db) => (await db.query(
      `SELECT ${COLUMNS} ${FROM} ${at ? "WHERE (e.entry_date, e.locked_at, e.entry_id) < ($1::date, $2::timestamptz, $3::uuid)" : ""}
       ORDER BY e.entry_date DESC, e.locked_at DESC, e.entry_id DESC LIMIT ${PAGE_SIZE + 1}`, [...(at ?? [])])).rows);
    const page = rows.slice(0, PAGE_SIZE), last = page.at(-1);
    return { entries: page.map(entryOut), next: rows.length > PAGE_SIZE ? Buffer.from(JSON.stringify([last.entry_date, last.locked_text, last.entry_id])).toString("base64url") : null };
  });

  app.get<{ Params: { id: string } }>("/v1/entries/:id", { schema: params("id") }, async (request) => {
    const s = await session(request);
    const row = await inScope(s, async (db) => (await db.query(`SELECT ${COLUMNS} ${FROM} WHERE e.entry_id = $1`, [request.params.id])).rows[0]);
    if (!row) throw missing("entry");
    return entryOut(row);
  });

  app.get("/v1/entries.csv", async (request, reply) => {
    const s = await session(request);
    const rows = await inScope(s, async (db) => (await db.query(`SELECT ${COLUMNS} ${FROM} ORDER BY e.entry_date, e.locked_at, e.entry_id`)).rows);
    const head = ["date", "description", "direction", "amount", "currency", "rate", "rate source", "rate date", "rate reason", "home amount", "home currency", "state", "entry", "corrects", "check", "check note", "void reason"];
    const lines = rows.map(entryOut).map((e) => [e.date, e.description, e.direction, e.amount.amount, e.amount.currency, e.fx.rate, e.fx.source, e.fx.asOf.toISOString().slice(0, 10), e.fx.reason ?? "", e.home.amount, e.home.currency,
      e.voided ? "voided" : e.replaced ? "replaced" : e.correctsEntryId ? "correction" : "entry", e.entryId, e.correctsEntryId ?? "", e.check?.state ?? "", e.check?.note ?? "", e.voided?.reason ?? ""]);
    // The mark at the start tells spreadsheet programs that Arabic text follows.
    return reply.headers({ "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="ledger-${s.country.toLowerCase()}-${now().toISOString().slice(0, 10)}.csv"` })
      .serializer(String).send(`\uFEFF${[[DISCLAIMER], head, ...lines].map((l) => l.map(csvCell).join(",")).join("\r\n")}\r\n`);
  });
}

const rateReason = () => new Refused(422, "RATE_REASON", "Another rate was used for this currency and day. Say why this one differs");

/**
 * A cell that starts like a formula is a formula to a spreadsheet, and a description can come from anyone's page.
 * In some regions a semicolon or a tab starts a new cell, even inside quotes.
 */
export const csvCell = (value: string) => {
  const safe = value.replace(/^(?=[=+\-@\t\r\n])|(?<=[;\t])(?=[=+\-@])/g, "'");
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};
function cursorIn(text: string): [string, string, string] {
  try {
    const v = JSON.parse(Buffer.from(text, "base64url").toString()) as unknown;
    if (Array.isArray(v) && v.length === 3 && isIsoDate(v[0]) && /^[0-9: .+-]{10,40}$/.test(v[1]) && /^[0-9a-f-]{36}$/.test(v[2])) return v as [string, string, string];
  } catch { /* answered below */ }
  throw new Refused(400, "BAD_REQUEST", "Not a place in this list");
}
const fxOf = (r: Record<string, any>): FxSnapshot => ({ id: r.fx_id, base: r.base, quote: r.quote, rateDigits: r.rate_digits, rateScale: r.rate_scale, source: r.source, isSample: r.is_sample, asOf: r.as_of.toISOString(), capturedAt: r.captured_at.toISOString() });
/** A voided entry is also marked `replaced`, so an app that does not know `voided` yet strikes it out and offers no correction. */
export const entryOut = (r: Record<string, any>) => ({
  entryId: r.entry_id as string, date: r.entry_date as string, description: r.description as string, direction: r.direction as "in" | "out", correctsEntryId: r.corrects_entry_id as string | null, replaced: r.replaced as boolean || r.void_reason !== null,
  lockedAt: r.locked_at, confirmedAt: r.confirmed_at, confirmedBy: r.confirmed_by_name as string | null, edited: r.edited_fields as string[], readBy: r.provider as string | null,
  amount: moneyOut(money(r.amount_minor, r.currency)), home: moneyOut(money(r.home_minor, r.home_currency)),
  fx: { rate: rateToString({ rateDigits: r.rate_digits, rateScale: r.rate_scale }), source: r.source as string, isSample: r.is_sample as boolean, asOf: r.as_of as Date, capturedAt: r.captured_at, reason: r.reason as string | null },
  check: r.check_state ? { state: r.check_state as "checked" | "question", note: r.check_note as string, by: r.checked_by_name as string | null, at: r.checked_at as Date } : null,
  ...(r.void_reason !== null && { voided: { reason: r.void_reason as string, by: r.voided_by_name as string | null, at: r.voided_at as Date } }),
});
