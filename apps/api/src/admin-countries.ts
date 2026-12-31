import type { FastifyInstance, FastifyRequest } from "fastify";
import type { PoolClient } from "@ledger/db";
import { isIsoDate } from "@ledger/domain";
import { COUNTRY_CODES } from "@ledger/domain/countries";
import { CURRENT, type Rules } from "@ledger/domain/rules";
import { COUNTRIES, Refused, body, id, missing, params, text } from "./http.ts";
import { hashOf } from "./rules.ts";

const PAGE_SIZE = 50, STATES = ["open", "offered", "accepted", "closed"];
interface Signature { taxYear: number; version: string; sha256: string; on: string }
interface Row { accountant_id: string; name: string; country_code: string; licence: string; issuer: string; languages: string[]; checked_by: string; checked_on: string; sample: boolean; disabled_at: string | null; signed: Signature[] }

/** Countries, requests and accountants, for the panel (ADR 0037, 0040). The database checks who may do what and writes the log. */
export function countryRoutes(app: FastifyInstance, staff: (r: FastifyRequest) => Promise<{ id: string }>, asStaff: <T>(staffId: string, work: (db: PoolClient) => Promise<T>) => Promise<T>): void {
  // The files are read once at the start. The newest file of a country speaks for it.
  const newest = new Map<string, Rules>();
  for (const r of CURRENT) if ((newest.get(r.country)?.taxYear ?? 0) < r.taxYear) newest.set(r.country, r);
  const isFor = (r: Rules, s: Signature) => s.taxYear === r.taxYear && s.version === r.version && s.sha256 === hashOf(r)!.toString("hex");
  const date = (given: string) => { if (!isIsoDate(given)) throw new Refused(422, "BAD_DATE", "Give a real date as year-month-day"); return given; };
  const accountants = async (db: PoolClient) => (await db.query("SELECT * FROM app.staff_accountants()")).rows as Row[];

  /** Counts, and what the files say. No ledger is read. */
  app.get("/admin/v1/countries", async (request) => {
    const s = await staff(request);
    const { counts, people, rates } = await asStaff(s.id, async (db) => ({ rates: (await db.query("SELECT source, day FROM app.rates_newest()")).rows as { source: string; day: string | null }[], counts: (await db.query("SELECT * FROM app.staff_countries()")).rows, people: (await accountants(db)).filter((a) => !a.disabled_at) }));
    const of = new Map(counts.map((c) => [c.country_code as string, c]));
    return { rates, countries: COUNTRY_CODES.map((code) => {
      const r = newest.get(code), by = r && people.filter((a) => a.country_code === code).flatMap((a) => a.signed.filter((x) => isFor(r, x)).map((x) => ({ name: a.name, on: x.on, sample: a.sample }))).sort((a, b) => Number(a.sample) - Number(b.sample) || (a.on < b.on ? -1 : 1))[0];
      return { code, level: r?.level ?? "basic", version: r?.version ?? null, readOn: r?.sources.map((x) => x.checkedOn).sort()[0] ?? null, signed: by ?? null, workspaces: of.get(code)?.workspaces ?? 0, waiting: of.get(code)?.waiting ?? 0 };
    }) };
  });

  app.get<{ Querystring: { state?: string; country?: string; after?: string } }>("/admin/v1/requests", { schema: { querystring: { type: "object", additionalProperties: false, properties: { state: { enum: STATES }, country: { enum: COUNTRIES }, after: id } } } }, async (request) => {
    const s = await staff(request), { state = "open", country = null, after = null } = request.query;
    const rows = await asStaff(s.id, async (db) => (await db.query(
      `SELECT request_id AS id, country_code AS country, language, tax_year AS "taxYear", state, question, asked_at AS "askedAt", accountant, sample, turned_down AS "turnedDown" FROM app.staff_requests($1, $2, $3, $4)`, [state, country, after, PAGE_SIZE + 1])).rows);
    return { requests: rows.slice(0, PAGE_SIZE), next: rows.length > PAGE_SIZE ? rows[PAGE_SIZE - 1].id as string : null };
  });
  app.post<{ Params: { id: string }; Body: { accountantId: string } }>("/admin/v1/requests/:id/offer", { schema: { ...params("id"), ...body({ accountantId: id }, ["accountantId"]) } }, async (request, reply) => {
    const s = await staff(request);
    if (!(await asStaff(s.id, async (db) => (await db.query("SELECT app.staff_offer($1, $2) AS done", [request.params.id, request.body.accountantId])).rows[0].done))) throw missing("open request");
    return reply.status(204).send();
  });

  /** `file` is what the accountant can sign today, and `signedOn` the day they did. */
  app.get("/admin/v1/accountants", async (request) => {
    const s = await staff(request), rows = await asStaff(s.id, accountants);
    return { accountants: rows.map((a) => {
      const r = newest.get(a.country_code);
      return {
        id: a.accountant_id, name: a.name, country: a.country_code, licence: a.licence, issuer: a.issuer, languages: a.languages, checkedBy: a.checked_by, checkedOn: a.checked_on, sample: a.sample, disabledAt: a.disabled_at,
        file: r ? { taxYear: r.taxYear, version: r.version, signedOn: a.signed.find((x) => isFor(r, x))?.on ?? null } : null,
      };
    }) };
  });
  app.post<{ Body: { name: string; country: string; licence: string; issuer: string; languages: string[]; checkedOn: string } }>("/admin/v1/accountants", {
    schema: body({ name: text(80), country: { enum: COUNTRIES }, licence: text(60), issuer: text(120), languages: { type: "array", minItems: 1, maxItems: 10, items: { type: "string", pattern: "^[a-z]{2}$" } }, checkedOn: text(10) }, ["name", "country", "licence", "issuer", "languages", "checkedOn"]),
  }, async (request, reply) => {
    const s = await staff(request), b = request.body;
    if ([b.name, b.licence, b.issuer].some((x) => !x.trim())) throw new Refused(400, "BAD_REQUEST", "A field is blank");
    const accountantId = await asStaff(s.id, async (db) => (await db.query("SELECT app.staff_accountant_add($1, $2, $3, $4, $5, $6) AS id", [b.name, b.country, b.licence, b.issuer, b.languages, date(b.checkedOn)])).rows[0].id);
    return reply.status(201).send({ accountantId });
  });
  app.post<{ Params: { id: string } }>("/admin/v1/accountants/:id/disable", { schema: params("id") }, async (request, reply) => {
    const s = await staff(request);
    if (!(await asStaff(s.id, async (db) => (await db.query("SELECT app.staff_accountant_disable($1) AS done", [request.params.id])).rows[0].done))) throw missing("accountant");
    return reply.status(204).send();
  });
  /** The version is the one staff saw. The hash comes from the file here, never from the page. */
  app.post<{ Params: { id: string }; Body: { country: string; taxYear: number; version: string; signedOn: string } }>("/admin/v1/accountants/:id/signatures", {
    schema: { ...params("id"), ...body({ country: { enum: COUNTRIES }, taxYear: { type: "integer", minimum: 2000, maximum: 2100 }, version: text(20), signedOn: text(10) }, ["country", "taxYear", "version", "signedOn"]) },
  }, async (request, reply) => {
    const s = await staff(request), b = request.body, r = CURRENT.find((x) => x.country === b.country && x.taxYear === b.taxYear && x.version === b.version);
    if (!r) throw new Refused(422, "UNKNOWN_RULES", "This version of the rules is not in use");
    if (!(await asStaff(s.id, async (db) => (await db.query("SELECT app.staff_sign($1, $2, $3, $4, $5, $6) AS done", [request.params.id, r.country, r.taxYear, r.version, hashOf(r), date(b.signedOn)])).rows[0].done))) throw new Refused(409, "ALREADY_SIGNED", "This signature is recorded already");
    return reply.status(204).send();
  });
}
