import type { FastifyInstance } from "fastify";
import { DISCLAIMER, todayIn } from "@ledger/domain";
import { COUNTRIES } from "@ledger/domain/countries";
import { clockOf, fileOf, levelOf, percentIn, rulesFor, rulesOn } from "@ledger/domain/rules";
import type { Context } from "./context.ts";
import { Refused, body, text } from "./http.ts";
import { readYear, yearOut } from "./tax-year.ts";

const YEAR = { type: "integer", minimum: 2000, maximum: 2100 };
export const taxYearQuery = { schema: { querystring: { type: "object", properties: { taxYear: YEAR } } } };

/** The rules an app shows, and the choice a person makes between them (ADR 0033, 0034). */
export function ruleRoutes(app: FastifyInstance, ctx: Context): void {
  const { now, session, owner, inScope, keys } = ctx;
  // The files are read once at the start, so the list cannot change while the server runs.
  const countries = Object.entries(COUNTRIES).map(([code, c]) => ({ code, currency: c.currency, level: levelOf(code) }));

  /** For the sign-up page, so nobody has signed in yet. It says nothing about anyone and may be kept for an hour. */
  app.get("/v1/countries", async (_, reply) => { reply.header("cache-control", "public, max-age=3600"); return { countries }; });

  /** The file of the person's own country as it is, with whose year it is. */
  app.get<{ Querystring: { taxYear?: number } }>("/v1/rules", taxYearQuery, async (request) => {
    const { country } = await session(request), asked = request.query.taxYear ?? rulesOn(country, todayIn(clockOf(country), now())).taxYear;
    const { rules, borrowed } = rulesFor(country, asked);
    return { ...fileOf(rules), level: rules.level, askedYear: asked, borrowed, disclaimer: DISCLAIMER };
  });

  /** One of the ways the country has, a percentage of the person's own, or neither to go back to the first way. */
  app.post<{ Body: { taxYear: number; scheme?: string; percent?: string } }>("/v1/tax-choice", {
    schema: body({ taxYear: YEAR, scheme: text(40), percent: text(10) }, ["taxYear"]),
  }, async (request, reply) => {
    const s = await owner(request), { taxYear, scheme, percent } = request.body;
    if (scheme !== undefined && percent !== undefined) throw new Refused(400, "BAD_REQUEST", "Send a way of counting or a percentage, not both");
    if (scheme !== undefined && !rulesFor(s.country, taxYear).rules.schemes.some((x) => x.id === scheme)) throw new Refused(422, "UNKNOWN_SCHEME", "This way of counting is not in the rules of this year");
    const own = percent === undefined ? null : percentIn(percent);
    if (percent !== undefined && own === null) throw new Refused(422, "BAD_PERCENT", "Give a percentage from 0 to 100, with at most two decimals");
    return reply.status(201).send(await inScope(s, async (db) => {
      await db.query("INSERT INTO tax_choices (tenant_id, region_id, country_code, tax_year, scheme_id, own_basis_points, chosen_by) VALUES ($1,$2,$3,$4,$5,$6,$7)", [...keys(s), taxYear, scheme ?? null, own, s.userId]);
      return yearOut(await readYear(db, s.country, taxYear));
    }));
  });
}
