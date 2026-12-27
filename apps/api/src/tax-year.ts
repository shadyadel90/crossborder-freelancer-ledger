import type { PoolClient } from "@ledger/db";
import { type Money, money, taxYearRange } from "@ledger/domain";
import { CURRENT, KEPT, type Rules, type SetAsideOut, type TaxChoice, type Totals, rulesFor, setAsideOut, versionOf } from "@ledger/domain/rules";

/** One tax year of a workspace: its rules, its money, and what the person chose. */
export interface TaxYear { readonly rules: Rules; readonly borrowed: boolean; readonly taxYear: number; readonly totals: Totals; readonly choice: TaxChoice; /** The version written down with the last entry of the year. */ readonly noted: string | null }

/** Money in and out for one tax year, added up by the database. Entries that were corrected or voided do not count. */
async function yearTotals(db: PoolClient, rules: Rules, taxYear: number): Promise<Totals> {
  const { start, end } = taxYearRange(rules, taxYear);
  const rows = (await db.query("SELECT direction, sum(home_minor)::bigint AS total, count(*)::int AS n FROM effective_entries WHERE entry_date BETWEEN $1 AND $2 GROUP BY direction", [start, end])).rows;
  const of = (d: string): Money => money(rows.find((r) => r.direction === d)?.total ?? 0n, rules.currency);
  return { receipts: of("in"), expenses: of("out"), used: rows.reduce((n, r) => n + r.n, 0) };
}
export async function readYear(db: PoolClient, country: string, taxYear: number): Promise<TaxYear> {
  const { rules, borrowed } = rulesFor(country, taxYear), totals = await yearTotals(db, rules, taxYear);
  const { rows: [c] } = await db.query(
    `SELECT t.scheme_id, t.own_basis_points, app.noted_rules($1) AS noted FROM (SELECT 1) one
     LEFT JOIN LATERAL (SELECT scheme_id, own_basis_points FROM tax_choices WHERE tax_year = $1 ORDER BY choice_id DESC LIMIT 1) t ON true`, [taxYear]);
  return { rules, borrowed, taxYear, totals, choice: { schemeId: c.scheme_id, own: c.own_basis_points === null ? null : BigInt(c.own_basis_points) }, noted: c.noted };
}
export const yearOut = (y: TaxYear): SetAsideOut => setAsideOut(y.rules, y.taxYear, y.totals, y.choice, y.noted, [...KEPT, ...CURRENT].find((r) => versionOf(r) === y.noted) ?? null);
