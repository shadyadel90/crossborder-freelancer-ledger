import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import type pg from "pg";
import { ExtractionGateway, type Extraction, type Provider, type QuotaLimits, type QuotaStore, type TenantScope, type Usage, NO_USAGE } from "@ledger/ai";
import { type DbActor, type PoolClient, type Scope, withScope } from "@ledger/db";
import {
  type CountryCode, type Currency, DISCLAIMER, type FxSnapshot, LedgerRefusal, MoneyError, PACKS, calculateSetAside, confirmFields,
  identitySnapshot, isCurrency, lockEntry, money, parseRate, sum, taxYearOf, toDecimal, upcomingDeadlines, reminderTimes, rateToString,
} from "@ledger/domain";
import { REGION_OF, RESIDENCY, type Region, deleteAfter, inspect, storageKey } from "@ledger/files";
import { toText } from "@ledger/files/to-text";
import { Busy, checkPassword } from "./password.ts";

export interface ServerOptions {
  readonly app: pg.Pool;
  readonly extractor: pg.Pool;
  readonly providers: readonly Provider[];
  readonly storageDir: string;
  readonly limits?: QuotaLimits;
  readonly now?: () => Date;
}

class Refused extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

interface Session { scope: Scope; country: CountryCode; userId: string; role: "owner" | "viewer"; actor: DbActor }

/** Counts calls in PostgreSQL, in one statement, so parallel requests cannot pass the limit. */
class PgQuotaStore implements QuotaStore {
  readonly #pool: pg.Pool;
  constructor(pool: pg.Pool) { this.#pool = pool; }
  #in<T>(s: TenantScope, work: (db: PoolClient) => Promise<T>) { return withScope(this.#pool, s, { kind: "ai" }, work); }
  reserve(s: TenantScope, limits: QuotaLimits): Promise<boolean> {
    return this.#in(s, async (db) => {
      await db.query("INSERT INTO ai_usage (tenant_id, region_id, country_code, day) VALUES ($1,$2,$3,(now() AT TIME ZONE 'UTC')::date) ON CONFLICT DO NOTHING", [s.tenantId, s.regionId, s.countryCode]);
      const r = await db.query("UPDATE ai_usage SET calls = calls + 1 WHERE day = (now() AT TIME ZONE 'UTC')::date AND calls < $1 AND micro_usd + simulated_micro_usd < $2", [limits.callsPerDay, limits.microUsdPerDay]);
      return r.rowCount === 1;
    });
  }
  async settle(s: TenantScope, microUsd: bigint, simulated: boolean): Promise<void> {
    const column = simulated ? "simulated_micro_usd" : "micro_usd";
    await this.#in(s, (db) => db.query(`UPDATE ai_usage SET ${column} = ${column} + $1 WHERE day = (now() AT TIME ZONE 'UTC')::date`, [microUsd]));
  }
  read(s: TenantScope): Promise<Usage> {
    return this.#in(s, async (db) => {
      const r = (await db.query("SELECT calls, micro_usd, simulated_micro_usd FROM ai_usage WHERE day = (now() AT TIME ZONE 'UTC')::date")).rows[0];
      return r ? { calls: r.calls, microUsd: r.micro_usd, simulatedMicroUsd: r.simulated_micro_usd } : NO_USAGE;
    });
  }
}

const UUID = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
const text = (maxLength: number) => ({ type: "string", minLength: 1, maxLength });
const id = { type: "string", pattern: UUID };
const body = (properties: Record<string, object>, required: string[]) => ({ body: { type: "object", additionalProperties: false, properties, required } });
const params = (...names: string[]) => ({ params: { type: "object", properties: Object.fromEntries(names.map((n) => [n, n === "line" ? { type: "integer", minimum: 0, maximum: 5000 } : id])), required: names } });

export function buildServer(options: ServerOptions): FastifyInstance {
  const now = options.now ?? (() => new Date());
  const quota = new PgQuotaStore(options.extractor);
  const gateway = new ExtractionGateway({ providers: options.providers, quota, ...(options.limits ? { limits: options.limits } : {}) });
  // Unknown fields are refused, not dropped: a client that sends one has the wrong idea of what it does.
  const app = Fastify({ bodyLimit: 11 * 1024 * 1024, ajv: { customOptions: { removeAdditional: false } } });

  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer" }, (_r, b, done) => done(null, b));
  app.setReplySerializer((payload) => JSON.stringify(payload, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
  app.setErrorHandler((error: Error & { validation?: unknown; code?: string; statusCode?: number }, _request, reply) => {
    const send = (status: number, code: string, message: string) => reply.status(status).send({ error: { code, message } });
    if (error instanceof Refused) return send(error.status, error.code, error.message);
    if (error instanceof LedgerRefusal) return send(error.code === "HUMAN_REQUIRED" ? 403 : 422, error.code, error.message);
    if (error instanceof MoneyError) return send(422, "BAD_AMOUNT", error.message);
    if (error instanceof Busy) return send(503, "BUSY", "Too many sign-ins at once, try again shortly");
    if (error.validation) return send(400, "BAD_REQUEST", error.message);
    if (error.code === "23505") return send(409, "ALREADY_DONE", "This was already recorded");
    if (error.statusCode && error.statusCode < 500) return send(error.statusCode, "BAD_REQUEST", error.message);
    console.error("request failed:", error.name, error.code ?? "");
    return send(500, "INTERNAL", "Something failed on our side. Nothing was saved");
  });

  /**
   * The token carries its scope so the row can be looked up under row security. The scope is only
   * a claim: a forged one points at rows that do not hold this token, and finds nothing.
   */
  async function session(request: FastifyRequest): Promise<Session> {
    const match = /^Bearer (EG|GB|US)\.([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/.exec(request.headers.authorization ?? "");
    const denied = new Refused(401, "SIGN_IN", "Sign in first");
    if (!match || !new RegExp(UUID).test(match[2]!)) throw denied;
    const country = match[1] as CountryCode;
    const scope: Scope = { tenantId: match[2]!, regionId: REGION_OF[country], countryCode: country };
    const row = await withScope(options.app, scope, { kind: "system" }, async (db) => (await db.query(
      `SELECT u.user_id, u.role FROM sessions s JOIN users u USING (tenant_id, region_id, country_code, user_id)
       WHERE s.token_sha256 = $1 AND s.expires_at > now() AND u.anonymized_at IS NULL`, [sha256(match[3]!)])).rows[0]);
    if (!row) throw denied;
    return { scope, country, userId: row.user_id, role: row.role, actor: { kind: "human", userId: row.user_id } };
  }
  const owner = async (request: FastifyRequest): Promise<Session> => {
    const s = await session(request);
    if (s.role !== "owner") throw new Refused(403, "READ_ONLY", "This account can look but not change anything");
    return s;
  };
  const keys = (s: Session) => [s.scope.tenantId, s.scope.regionId, s.scope.countryCode];
  const inScope = <T>(s: Session, work: (db: PoolClient) => Promise<T>) => withScope(options.app, s.scope, s.actor, work);
  const missing = (what: string) => new Refused(404, "NOT_FOUND", `No such ${what}`);
  const human = (s: Session) => ({ kind: "human", userId: s.userId }) as const;

  app.post<{ Body: { tenantId: string; country: CountryCode; email: string; password: string } }>("/v1/sessions", {
    schema: body({ tenantId: id, country: { enum: ["EG", "GB", "US"] }, email: text(254), password: text(200) }, ["tenantId", "country", "email", "password"]),
  }, async (request, reply) => {
    const { tenantId, country, email, password } = request.body;
    const scope: Scope = { tenantId, regionId: REGION_OF[country], countryCode: country };
    const user = await withScope(options.app, scope, { kind: "system" }, async (db) =>
      (await db.query("SELECT user_id, password_hash FROM users WHERE lower(email) = lower($1)", [email])).rows[0]);
    if (!(await checkPassword(user?.password_hash ?? null, password))) throw new Refused(401, "SIGN_IN", "Email or password is wrong");
    const secret = randomBytes(32).toString("base64url");
    await withScope(options.app, scope, { kind: "system" }, (db) => db.query(
      "INSERT INTO sessions VALUES ($1,$2,$3,$4,$5, now() + interval '12 hours')", [tenantId, scope.regionId, country, sha256(secret), user.user_id]));
    return reply.status(201).send({ token: `${country}.${tenantId}.${secret}` });
  });

  app.delete("/v1/sessions", async (request, reply) => {
    const s = await session(request);
    await inScope(s, (db) => db.query("DELETE FROM sessions WHERE user_id = $1", [s.userId]));
    return reply.status(204).send();
  });

  app.delete("/v1/me", async (request, reply) => {
    const s = await session(request);
    await inScope(s, async (db) => {
      await db.query("SELECT app.anonymize_user($1)", [s.userId]);
      await db.query("DELETE FROM sessions WHERE user_id = $1", [s.userId]);
    });
    return reply.status(204).send();
  });

  app.post("/v1/documents", async (request, reply) => {
    const s = await owner(request);
    if (!Buffer.isBuffer(request.body)) throw new Refused(415, "BAD_REQUEST", "Send the file as application/octet-stream");
    const bytes = request.body;
    const name = String(request.headers["x-file-name"] ?? "");
    const digest = createHash("sha256").update(bytes).digest();
    const key = storageKey(s.scope, digest.toString("hex"));
    const places = RESIDENCY[s.scope.regionId as Region];
    // Written to quarantine first. Nothing reads it from there except the type check.
    const held = join(options.storageDir, places.quarantine, `${key}.${randomBytes(6).toString("hex")}`);
    const kept = join(options.storageDir, places.bucket, key);
    await mkdir(dirname(held), { recursive: true });
    await writeFile(held, bytes, { mode: 0o600 });
    try {
      const type = inspect(name, new Uint8Array(await readFile(held)));
      if (!type.ok) throw new Refused(422, type.refusal, "This file was refused. Send a PDF, PNG, JPEG or CSV whose name matches its content");
      return await inScope(s, async (db) => {
        const made = (await db.query(
          `INSERT INTO documents (tenant_id, region_id, country_code, sha256, media_type, byte_size, storage_key, state, uploaded_by, delete_after)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'accepted',$8,$9) ON CONFLICT (tenant_id, region_id, country_code, sha256) DO NOTHING RETURNING document_id, delete_after`,
          [...keys(s), digest, type.mediaType, bytes.length, key, s.userId, deleteAfter(now().toISOString())])).rows[0];
        if (!made) {
          const first = (await db.query("SELECT document_id FROM documents WHERE sha256 = $1", [digest])).rows[0];
          return reply.status(409).send({ error: { code: "DUPLICATE", message: "You already uploaded this file" }, documentId: first.document_id });
        }
        await mkdir(dirname(kept), { recursive: true });
        await rename(held, kept);
        return reply.status(201).send({ documentId: made.document_id, mediaType: type.mediaType, deleteAfter: made.delete_after });
      });
    } finally {
      await rm(held, { force: true });
    }
  });

  app.post<{ Params: { id: string } }>("/v1/documents/:id/extract", { schema: params("id") }, async (request, reply) => {
    const s = await owner(request);
    const doc = await inScope(s, async (db) => (await db.query("SELECT media_type, storage_key FROM documents WHERE document_id = $1 AND state = 'accepted'", [request.params.id])).rows[0]);
    if (!doc) throw missing("document");
    const bytes = new Uint8Array(await readFile(join(options.storageDir, RESIDENCY[s.scope.regionId as Region].bucket, doc.storage_key)));
    const result = await gateway.extract({ ...s.scope, countryCode: s.country } as TenantScope, await toText(doc.media_type, bytes));
    const proposal = result.extraction ?? { kind: "receipt", issuer: null, lines: [], questions: [] };
    // Saved by the role that can write proposals and nothing else.
    const row = await withScope(options.extractor, s.scope, { kind: "ai" }, async (db) => (await db.query(
      `INSERT INTO extractions (tenant_id, region_id, country_code, document_id, provider, mode, status, proposal, injection_flags, attempts, cost_micro_usd, cost_simulated)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING extraction_id`,
      [...keys(s), request.params.id, result.provider, result.mode, result.status, JSON.stringify(proposal), [...new Set(result.flags.map((f) => f.rule))], result.attempts, result.costMicroUsd, result.costSimulated])).rows[0]);
    return reply.status(201).send({ extractionId: row.extraction_id, ...result });
  });

  const field = (maxLength: number) => ({ type: ["string", "null"], maxLength });
  app.post<{ Params: { id: string; line: number }; Body: { date: string | null; description: string; direction: "in" | "out" | null; amount: string | null; currency: string | null } }>("/v1/extractions/:id/lines/:line/confirm", {
    schema: { ...params("id", "line"), ...body({ date: field(10), description: { type: "string", maxLength: 500 }, direction: { enum: ["in", "out", null] }, amount: field(24), currency: field(3) }, ["date", "description", "direction", "amount", "currency"]) },
  }, async (request, reply) => {
    const s = await owner(request);
    return inScope(s, async (db) => {
      const row = (await db.query("SELECT proposal FROM extractions WHERE extraction_id = $1", [request.params.id])).rows[0];
      const proposed = (row?.proposal as Extraction | undefined)?.lines[request.params.line];
      if (!proposed) throw missing("proposed line");
      const c = confirmFields(human(s), proposed, request.body, { id: "", at: now().toISOString() });
      const made = (await db.query(
        `INSERT INTO confirmations (tenant_id, region_id, country_code, extraction_id, line_index, confirmed_by, entry_date, description, direction, amount_minor, currency, edited_fields)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING confirmation_id`,
        [...keys(s), request.params.id, request.params.line, s.userId, c.date, c.description, c.direction, c.amount.minor, c.amount.currency, c.edited])).rows[0];
      return reply.status(201).send({ confirmationId: made.confirmation_id, edited: c.edited });
    });
  });

  /** A correction starts from a person, not from a document, so it has no proposal behind it. */
  app.post<{ Body: { date: string; description: string; direction: "in" | "out"; amount: string; currency: string } }>("/v1/confirmations", {
    schema: body({ date: text(10), description: text(500), direction: { enum: ["in", "out"] }, amount: text(24), currency: text(3) }, ["date", "description", "direction", "amount", "currency"]),
  }, async (request, reply) => {
    const s = await owner(request);
    const c = confirmFields(human(s), request.body, request.body, { id: "", at: now().toISOString() });
    const made = await inScope(s, async (db) => (await db.query(
      `INSERT INTO confirmations (tenant_id, region_id, country_code, confirmed_by, entry_date, description, direction, amount_minor, currency)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING confirmation_id`,
      [...keys(s), s.userId, c.date, c.description, c.direction, c.amount.minor, c.amount.currency])).rows[0]);
    return reply.status(201).send({ confirmationId: made.confirmation_id });
  });

  app.post<{ Body: { base: string; rate: string; source: string; isSample: boolean; asOf: string } }>("/v1/fx-snapshots", {
    schema: body({ base: text(3), rate: text(20), source: text(80), isSample: { type: "boolean" }, asOf: { type: "string", format: "date-time" } }, ["base", "rate", "source", "isSample", "asOf"]),
  }, async (request, reply) => {
    const s = await owner(request);
    const { base, rate, source, isSample, asOf } = request.body;
    if (!isCurrency(base)) throw new Refused(422, "BAD_CURRENCY", "Pick a supported currency");
    if (base === PACKS[s.country].homeCurrency) throw new Refused(422, "BAD_CURRENCY", "Your home currency needs no rate");
    const parsed = parseRate(rate);
    const made = await inScope(s, async (db) => (await db.query(
      `INSERT INTO fx_snapshots (tenant_id, region_id, country_code, base, quote, rate_digits, rate_scale, source, is_sample, as_of)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING fx_id`,
      [...keys(s), base, PACKS[s.country].homeCurrency, parsed.rateDigits, parsed.rateScale, source, isSample, asOf])).rows[0]);
    return reply.status(201).send({ fxId: made.fx_id });
  });

  app.post<{ Body: { confirmationId: string; fxId?: string; correctsEntryId?: string } }>("/v1/entries", {
    schema: body({ confirmationId: id, fxId: id, correctsEntryId: id }, ["confirmationId"]),
  }, async (request, reply) => {
    const s = await owner(request);
    const { confirmationId, fxId, correctsEntryId } = request.body;
    const home = PACKS[s.country].homeCurrency;
    return inScope(s, async (db) => {
      const c = (await db.query("SELECT * FROM confirmations WHERE confirmation_id = $1", [confirmationId])).rows[0];
      if (!c) throw missing("confirmation");
      if (correctsEntryId && !(await db.query("SELECT 1 FROM ledger_entries WHERE entry_id = $1", [correctsEntryId])).rowCount) throw missing("entry");
      let fx: FxSnapshot;
      if (c.currency === home) {
        const at = now().toISOString();
        fx = identitySnapshot(home, at);
        const made = (await db.query(
          `INSERT INTO fx_snapshots (tenant_id, region_id, country_code, base, quote, rate_digits, rate_scale, source, is_sample, as_of)
           VALUES ($1,$2,$3,$4,$4,1,0,'IDENTITY',false,$5) RETURNING fx_id`, [...keys(s), home, at])).rows[0];
        fx = { ...fx, id: made.fx_id };
      } else {
        const f = fxId ? (await db.query("SELECT * FROM fx_snapshots WHERE fx_id = $1", [fxId])).rows[0] : null;
        if (!f) throw new Refused(422, "RATE_NEEDED", `Give a rate from ${c.currency} to ${home}`);
        fx = { id: f.fx_id, base: f.base, quote: f.quote, rateDigits: f.rate_digits, rateScale: f.rate_scale, source: f.source, isSample: f.is_sample, asOf: f.as_of.toISOString(), capturedAt: f.captured_at.toISOString() };
      }
      const entry = lockEntry(human(s), {
        confirmationId, confirmedBy: c.confirmed_by, confirmedAt: c.confirmed_at.toISOString(), date: c.entry_date, description: c.description,
        direction: c.direction, amount: money(c.amount_minor, c.currency as Currency), edited: c.edited_fields,
      }, fx, { id: "", at: now().toISOString() }, correctsEntryId ?? null);
      const made = (await db.query(
        `INSERT INTO ledger_entries (tenant_id, region_id, country_code, confirmation_id, fx_id, home_minor, home_currency, corrects_entry_id, locked_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING entry_id`,
        [...keys(s), confirmationId, fx.id, entry.home.minor, entry.home.currency, correctsEntryId ?? null, s.userId])).rows[0];
      return reply.status(201).send({ entryId: made.entry_id, home: { amount: toDecimal(entry.home), currency: home }, rate: rateToString(fx) });
    });
  });

  app.get("/v1/entries", async (request) => {
    const s = await session(request);
    const rows = await inScope(s, async (db) => (await db.query(
      `SELECT e.entry_id, c.entry_date, c.description, c.direction, c.amount_minor, c.currency, e.home_minor, e.home_currency, e.corrects_entry_id, e.locked_at,
              f.rate_digits, f.rate_scale, f.source, f.is_sample, f.as_of, f.captured_at
       FROM ledger_entries e JOIN confirmations c USING (tenant_id, region_id, country_code, confirmation_id) JOIN fx_snapshots f USING (tenant_id, region_id, country_code, fx_id)
       ORDER BY c.entry_date, e.locked_at`)).rows);
    return { entries: rows.map((r) => ({
      entryId: r.entry_id, date: r.entry_date, description: r.description, direction: r.direction, correctsEntryId: r.corrects_entry_id, lockedAt: r.locked_at,
      amount: { amount: toDecimal(money(r.amount_minor, r.currency)), currency: r.currency }, home: { amount: toDecimal(money(r.home_minor, r.home_currency)), currency: r.home_currency },
      fx: { rate: rateToString({ rateDigits: r.rate_digits, rateScale: r.rate_scale }), source: r.source, isSample: r.is_sample, asOf: r.as_of, capturedAt: r.captured_at },
    })) };
  });

  app.get<{ Querystring: { taxYear?: number } }>("/v1/set-aside", { schema: { querystring: { type: "object", properties: { taxYear: { type: "integer", minimum: 2000, maximum: 2100 } } } } }, async (request) => {
    const s = await session(request);
    const pack = PACKS[s.country];
    const taxYear = request.query.taxYear ?? taxYearOf(pack, now().toISOString().slice(0, 10));
    const rows = await inScope(s, async (db) => (await db.query("SELECT entry_date, direction, home_minor FROM effective_entries")).rows);
    const total = (direction: string) => sum(rows.filter((r) => r.direction === direction && taxYearOf(pack, r.entry_date) === taxYear).map((r) => money(r.home_minor, pack.homeCurrency)), pack.homeCurrency);
    const r = calculateSetAside(pack, total("in"), total("out"));
    return {
      disclaimer: DISCLAIMER, rates: "ILLUSTRATIVE_NOT_OFFICIAL", pack: { id: pack.id, version: pack.version }, taxYear, currency: pack.homeCurrency,
      receipts: toDecimal(r.receipts), expenses: toDecimal(r.expenses), profit: toDecimal(r.profit), setAside: toDecimal(r.total), yours: toDecimal(r.yours),
      buckets: r.buckets.map((b) => ({ id: b.bucketId, amount: toDecimal(b.amount) })),
    };
  });

  app.get("/v1/deadlines", async (request) => {
    const s = await session(request);
    const pack = PACKS[s.country];
    return { disclaimer: DISCLAIMER, deadlines: upcomingDeadlines(pack, now().toISOString().slice(0, 10)).map((d) => ({
      id: d.rule.id, date: d.date, movedFrom: d.movedFrom, appliesWhen: d.rule.appliesWhen, confidence: d.rule.confidence, source: pack.citations[d.rule.citation], reminders: reminderTimes(d, pack),
    })) };
  });

  app.get("/v1/usage", async (request) => {
    const s = await session(request);
    return { day: now().toISOString().slice(0, 10), ...(await quota.read({ ...s.scope, countryCode: s.country } as TenantScope)) };
  });

  app.get("/v1/audit", async (request) => {
    const s = await session(request);
    return { events: await inScope(s, async (db) => (await db.query("SELECT at, action, subject_id, actor_kind, human_id, assisted_by, detail FROM audit_log ORDER BY audit_id DESC LIMIT 200")).rows) };
  });

  return app;
}

const sha256 = (value: string) => createHash("sha256").update(value).digest();
