import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { FastifyInstance } from "fastify";
import { type Extraction, ExtractionGateway, type TenantScope, type TraceStep } from "@ledger/ai";
import { withScope } from "@ledger/db";
import { type MediaType, Unreadable, RESIDENCY, type Region, deleteAfter, inspect, storageKey } from "@ledger/files";
import { withoutPlace } from "@ledger/files/place";
import { pageCount, pageImage, toText } from "@ledger/files/to-text";
import { placeOf as placeIn, removePage } from "./keep.ts";
import type { Context, Session } from "./context.ts";
import { Refused, id, missing, params, sha256 } from "./http.ts";
import type { PgQuotaStore } from "./quota.ts";

const PAGE_SIZE = 50;

export function documentRoutes(app: FastifyInstance, ctx: Context, quota: PgQuotaStore): void {
  const { options, now, session, owner, keys, inScope } = ctx;
  const gateway = new ExtractionGateway({ providers: options.providers, quota, ...(options.limits ? { limits: options.limits } : {}) });
  const placeOf = (s: Session, key: string) => placeIn(options.storageDir, s.scope.regionId, key);
  /** Beside the file, so they live in its region and go when it goes. */
  const textOf = (kept: string) => `${kept}.txt`, traceOf = (kept: string, extractionId: string) => `${kept}.${extractionId}.json`;

  // The sign-in is checked before the file is taken in, so a stranger cannot fill the memory. The second check is for a sign-in that ended meanwhile.
  app.post("/v1/documents", { bodyLimit: 11 * 1024 * 1024, onRequest: async (request) => { await owner(request); } }, async (request, reply) => {
    const s = await owner(request);
    if (!Buffer.isBuffer(request.body)) throw new Refused(415, "BAD_REQUEST", "Send the file as application/octet-stream");
    const bytes = request.body, name = fileName(request.headers["x-file-name"]);
    const digest = sha256(bytes), key = storageKey(s.scope, digest.toString("hex"));
    // Written to quarantine first. Nothing reads it from there except the type check.
    const held = join(options.storageDir, RESIDENCY[s.scope.regionId as Region].quarantine, `${key}.${randomBytes(6).toString("hex")}`);
    const kept = placeOf(s, key);
    await mkdir(dirname(held), { recursive: true });
    await writeFile(held, bytes, { mode: 0o600 });
    let moved = false;
    try {
      const type = inspect(name, new Uint8Array(await readFile(held)));
      if (!type.ok) throw new Refused(422, type.refusal, "This file was refused. Send a PDF, PNG, JPEG or CSV whose name matches its content");
      if (type.mediaType === "application/pdf") await pageCount(new Uint8Array(bytes)); // refuses one that no later step could open
      // The hash above is of what arrived, so the same photo is still known when it comes again.
      const clean = withoutPlace(type.mediaType, bytes);
      if (!clean.equals(bytes)) await writeFile(held, clean, { mode: 0o600 });
      // Answered after the transaction has ended. Before that, the next request would not find the page.
      const done = await inScope(s, async (db) => {
        const made = (await db.query(
          `INSERT INTO documents (tenant_id, region_id, country_code, sha256, media_type, byte_size, storage_key, state, uploaded_by, delete_after, file_name)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'accepted',$8,$9,$10) ON CONFLICT (tenant_id, region_id, country_code, sha256) DO NOTHING RETURNING document_id, delete_after`,
          [...keys(s), digest, type.mediaType, bytes.length, key, s.userId, deleteAfter(now().toISOString()), name])).rows[0];
        if (!made) {
          const first = (await db.query("SELECT document_id FROM documents WHERE sha256 = $1", [digest])).rows[0];
          return [409, { error: { code: "DUPLICATE", message: "You already uploaded this file" }, documentId: first.document_id }] as const;
        }
        await mkdir(dirname(kept), { recursive: true });
        await rename(held, kept);
        moved = true;
        return [201, { documentId: made.document_id, mediaType: type.mediaType, deleteAfter: made.delete_after }] as const;
      });
      return reply.status(done[0]).send(done[1]);
    } catch (error) {
      if (moved) await removePage(kept); // it was not stored after all, so no row would ever lead to the file
      throw error;
    } finally {
      await rm(held, { force: true });
    }
  });

  /** Newest first. `lines` and `done` come from the newest reading, and are null before the first one. */
  app.get<{ Querystring: { before?: string } }>("/v1/documents", {
    schema: { querystring: { type: "object", additionalProperties: false, properties: { before: id } } },
  }, async (request) => {
    const s = await session(request);
    const rows = await inScope(s, async (db) => (await db.query(
      `SELECT d.document_id, d.file_name, d.media_type, d.uploaded_at, d.state, d.lines, CASE WHEN d.lines IS NOT NULL THEN d.lines_done END AS done FROM documents d
       WHERE $1::uuid IS NULL OR (d.uploaded_at, d.document_id) < (SELECT p.uploaded_at, p.document_id FROM documents p WHERE p.document_id = $1)
       ORDER BY d.uploaded_at DESC, d.document_id DESC LIMIT ${PAGE_SIZE + 1}`, [request.query.before ?? null])).rows);
    const page = rows.slice(0, PAGE_SIZE);
    return {
      documents: page.map((d) => ({ documentId: d.document_id, fileName: d.file_name, mediaType: d.media_type, uploadedAt: d.uploaded_at, deleted: d.state === "deleted", lines: d.lines, done: d.done })),
      next: rows.length > PAGE_SIZE ? page.at(-1)!.document_id : null,
    };
  });

  async function find(s: Session, documentId: string) {
    const d = await inScope(s, async (db) => (await db.query("SELECT * FROM documents WHERE document_id = $1 AND state IN ('accepted', 'deleted')", [documentId])).rows[0]);
    if (!d) throw missing("document");
    return d as { document_id: string; file_name: string; media_type: MediaType; storage_key: string; uploaded_at: Date; delete_after: string; state: string };
  }
  const gone = () => new Refused(410, "FILE_DELETED", "This file passed its date and was deleted. Its entries are still in the ledger");

  app.get<{ Params: { id: string } }>("/v1/documents/:id", { schema: params("id") }, async (request) => {
    const s = await session(request), d = await find(s, request.params.id), kept = placeOf(s, d.storage_key), deleted = d.state === "deleted";
    const { reading, done } = await inScope(s, async (db) => {
      const reading = (await db.query("SELECT * FROM extractions WHERE document_id = $1 ORDER BY seq DESC LIMIT 1", [d.document_id])).rows[0];
      const done = reading ? (await db.query(
        `SELECT c.line_index, e.entry_id, false AS repeats FROM confirmations c JOIN ledger_entries e USING (tenant_id, region_id, country_code, confirmation_id) WHERE c.extraction_id = $1
         UNION ALL SELECT line_index, entry_id, true FROM payment_repeats WHERE extraction_id = $1`, [reading.extraction_id])).rows : [];
      return { reading, done };
    });
    const entries = new Map(done.map((x) => [x.line_index as number, { entryId: x.entry_id as string, ...(x.repeats && { repeats: true }) }]));
    const readOr = async <T>(path: string, parse: (t: string) => T, otherwise: T) => { try { return parse(await readFile(path, "utf8")); } catch { return otherwise; } };
    return {
      documentId: d.document_id, fileName: d.file_name, mediaType: d.media_type, uploadedAt: d.uploaded_at, deleteAfter: d.delete_after, deleted,
      pages: deleted || d.media_type !== "application/pdf" ? 1 : await pageCount(new Uint8Array(await readFile(kept))).catch((e) => { if (e instanceof Unreadable) return 1; throw e; }),
      reading: reading ? {
        extractionId: reading.extraction_id, provider: reading.provider, mode: reading.mode, status: reading.status, flags: reading.injection_flags, attempts: reading.attempts,
        costMicroUsd: reading.cost_micro_usd, costSimulated: reading.cost_simulated,
        lines: (reading.proposal as Extraction).lines.map((l, i) => ({ ...l, ...(entries.get(i) ?? { entryId: null }) })), questions: (reading.proposal as Extraction).questions,
        text: await readOr(textOf(kept), (t) => t, ""), trace: await readOr(traceOf(kept, reading.extraction_id), (t) => JSON.parse(t) as TraceStep[], []),
      } : null,
    };
  });

  /** A picture of one page, or the text of a CSV. The original PDF is never handed to the browser. */
  app.get<{ Params: { id: string }; Querystring: { page: number } }>("/v1/documents/:id/page", {
    schema: { ...params("id"), querystring: { type: "object", additionalProperties: false, properties: { page: { type: "integer", minimum: 1, maximum: 30, default: 1 } } } },
  }, async (request, reply) => {
    const s = await session(request), d = await find(s, request.params.id);
    if (d.state === "deleted") throw gone();
    const bytes = await readFile(placeOf(s, d.storage_key)), pdf = d.media_type === "application/pdf";
    const shown = pdf ? await pageImage(bytes, request.query.page) : bytes;
    if (!shown) throw missing("page");
    return reply.headers({
      "content-type": pdf ? "image/png" : d.media_type === "text/csv" ? "text/plain; charset=utf-8" : d.media_type,
      "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox",
    }).send(Buffer.from(shown));
  });

  app.post<{ Params: { id: string } }>("/v1/documents/:id/extract", { schema: params("id") }, async (request, reply) => {
    const s = await owner(request), d = await find(s, request.params.id);
    if (d.state === "deleted") throw gone();
    const settled = () => new Refused(409, "PAGE_SETTLED", "A line of this page is already in the ledger, so the page is not read again");
    // Asked first to save a call. The database refuses it again below, for the case where a line is locked meanwhile.
    if ((await inScope(s, (db) => db.query("SELECT 1 FROM documents WHERE document_id = $1 AND lines_done > 0", [d.document_id]))).rowCount) throw settled();
    const kept = placeOf(s, d.storage_key);
    const text = await toText(d.media_type, new Uint8Array(await readFile(kept)));
    const people = (await inScope(s, (db) => db.query("SELECT display_name FROM users WHERE anonymized_at IS NULL AND display_name IS NOT NULL"))).rows.map((u) => u.display_name as string);
    const result = await gateway.extract({ ...s.scope, countryCode: s.country } as TenantScope, text, people);
    ctx.log("info", "page.read", { document: d.document_id, provider: result.provider, mode: result.mode, status: result.status, attempts: result.attempts, micro_usd: result.costMicroUsd, simulated: result.costSimulated, flags: result.flags.length });
    const proposal = result.extraction ?? { kind: "receipt", issuer: null, lines: [], questions: [] };
    // Saved by the role that can write proposals and nothing else.
    const row = await withScope(options.extractor, s.scope, { kind: "ai" }, async (db) => (await db.query(
      `INSERT INTO extractions (tenant_id, region_id, country_code, document_id, provider, mode, status, proposal, injection_flags, attempts, cost_micro_usd, cost_simulated)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING extraction_id`,
      [...keys(s), d.document_id, result.provider, result.mode, result.status, JSON.stringify(proposal), [...new Set(result.flags.map((f) => f.rule))], result.attempts, result.costMicroUsd, result.costSimulated])).rows[0])
      .catch((e: { hint?: string }) => { throw e.hint === "PAGE_SETTLED" ? settled() : e; });
    const json = JSON.stringify(result.trace, (_, v) => (typeof v === "bigint" ? v.toString() : v));
    await Promise.all([writeFile(textOf(kept), text, { mode: 0o600 }), writeFile(traceOf(kept, row.extraction_id), json, { mode: 0o600 })]);
    return reply.status(201).send({ extractionId: row.extraction_id, ...result });
  });
}

/** Header values are Latin letters only, so the client percent-encodes the name. Only the last part of a path is kept. */
export function fileName(header: unknown): string {
  let name = String(header ?? "");
  try { name = decodeURIComponent(name); } catch { /* sent as it is */ }
  return basename(name.replace(/\\/g, "/")).replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, "").slice(-200) || "page";
}
