import type { FastifyInstance } from "fastify";
import type { PoolClient } from "@ledger/db";
import { DISCLAIMER, todayIn } from "@ledger/domain";
import { clockOf, rulesOn, suggestionsOut } from "@ledger/domain/rules";
import type { Context } from "./context.ts";
import { Refused, body, id, missing, params, text } from "./http.ts";
import { invite } from "./people.ts";
import { taxYearQuery } from "./rules.ts";
import { readYear } from "./tax-year.ts";

/** What the law may ask of a person, from the country's file, and the way to a real accountant (ADR 0036, 0037). No model takes part. */
export function helpRoutes(app: FastifyInstance, ctx: Context): void {
  const { now, session, owner, inScope, keys } = ctx;
  const thisYear = (country: string) => rulesOn(country, todayIn(clockOf(country), now())).taxYear;

  app.get<{ Querystring: { taxYear?: number } }>("/v1/suggestions", taxYearQuery, async (request) => {
    const s = await session(request), taxYear = request.query.taxYear ?? thisYear(s.country);
    return inScope(s, async (db) => {
      const y = await readYear(db, s.country, taxYear), away = (await db.query("SELECT suggestion_id AS id FROM suggestions_away WHERE tax_year = $1", [taxYear])).rows.map((r) => r.id as string);
      return { disclaimer: DISCLAIMER, taxYear, borrowed: y.borrowed ? y.rules.taxYear : null, suggestions: suggestionsOut(y.rules, y.totals.receipts, new Set(away)) };
    });
  });
  app.post<{ Params: { id: string }; Querystring: { taxYear?: number } }>("/v1/suggestions/:id/away", { schema: { ...taxYearQuery.schema, params: { type: "object", properties: { id: text(40) }, required: ["id"] } } }, async (request, reply) => {
    const s = await owner(request), taxYear = request.query.taxYear ?? thisYear(s.country);
    await inScope(s, async (db) => {
      if (!(await readYear(db, s.country, taxYear)).rules.suggestions.some((x) => x.id === request.params.id)) throw missing("suggestion");
      await db.query("INSERT INTO suggestions_away (tenant_id, region_id, country_code, tax_year, suggestion_id, put_by) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING", [...keys(s), taxYear, request.params.id, s.userId]);
    });
    return reply.status(204).send();
  });

  /** The request that is not closed, or null. `listed` says whether the team knows a real accountant for this country. */
  const current = async (db: PoolClient) => {
    const { rows: [r] } = await db.query('SELECT request_id AS id, language, tax_year AS "taxYear", question, state, asked_at AS "askedAt", offered_at AS "offeredAt", accepted_at AS "acceptedAt", app.accountant_listed() AS listed FROM (SELECT 1) one LEFT JOIN help_requests ON state <> \'closed\'');
    const { listed, ...request } = r;
    const accountant = request.id && (await db.query('SELECT accountant_id AS id, name, country_code AS country, licence, issuer, languages, checked_by AS "checkedBy", checked_on AS "checkedOn", sample FROM app.offered_accountant($1)', [request.id])).rows[0];
    return { listed: listed as boolean, request: request.id ? { ...request, accountant: accountant ?? null } : null };
  };
  app.get("/v1/help", async (request) => inScope(await session(request), current));

  app.post<{ Body: { question: string; language: "en" | "ar" } }>("/v1/help", { schema: body({ question: text(1000), language: { enum: ["en", "ar"] } }, ["question", "language"]) }, async (request, reply) => {
    const s = await owner(request), { question, language } = request.body;
    if (!question.trim()) throw new Refused(422, "NOTE_NEEDED", "Say what the question is");
    return reply.status(201).send(await inScope(s, async (db) => {
      await db.query("INSERT INTO help_requests (tenant_id, region_id, country_code, language, tax_year, question, asked_by) VALUES ($1,$2,$3,$4,$5,$6,$7)", [...keys(s), language, thisYear(s.country), question.trim(), s.userId])
        .catch((e: { code?: string }) => { throw e.code === "23505" ? new Refused(409, "ONE_REQUEST", "One question at a time. Close the open one first") : e; });
      return current(db);
    }));
  });

  /** The person answers about the accountant they were shown. If the team has put someone else there since, nobody is let in. */
  const answer = async (db: PoolClient, request: string, accountant: string, state: "accepted" | "open") => {
    if (!(await db.query("UPDATE help_requests SET state = $3 WHERE request_id = $1 AND accountant_id = $2 AND state = 'offered'", [request, accountant, state])).rowCount) throw new Refused(409, "HELP_STEP", "This request has moved on. Load it again");
  };
  const about = { schema: { ...params("id"), ...body({ accountantId: id }, ["accountantId"]) } };
  app.post<{ Params: { id: string }; Body: { accountantId: string } }>("/v1/help/:id/accept", about, async (request, reply) => {
    const s = await owner(request);
    return reply.status(201).send(await inScope(s, async (db) => { await answer(db, request.params.id, request.body.accountantId, "accepted"); return invite(db, s); }));
  });
  app.post<{ Params: { id: string }; Body: { accountantId: string } }>("/v1/help/:id/decline", about, async (request, reply) => {
    const s = await owner(request);
    await inScope(s, (db) => answer(db, request.params.id, request.body.accountantId, "open"));
    return reply.status(204).send();
  });
  app.post<{ Params: { id: string } }>("/v1/help/:id/close", { schema: params("id") }, async (request, reply) => {
    const s = await owner(request);
    if (!(await inScope(s, (db) => db.query("UPDATE help_requests SET state = 'closed' WHERE request_id = $1 AND state <> 'closed'", [request.params.id]))).rowCount) throw missing("open request");
    return reply.status(204).send();
  });
}
