import type pg from "pg";
import { type Hold, type QuotaLimits, type QuotaStore, type TenantScope, type Usage, NO_USAGE } from "@ledger/ai";
import { type PoolClient, withScope } from "@ledger/db";

const columnOf = (simulated: boolean) => (simulated ? "simulated_micro_usd" : "micro_usd");

/** Counts calls and holds their cost in PostgreSQL, in one statement, so parallel requests cannot pass either limit. */
export class PgQuotaStore implements QuotaStore {
  readonly #pool: pg.Pool;
  constructor(pool: pg.Pool) { this.#pool = pool; }
  #in<T>(s: TenantScope, work: (db: PoolClient) => Promise<T>) { return withScope(this.#pool, s, { kind: "ai" }, work); }
  reserve(s: TenantScope, limits: QuotaLimits, microUsd: bigint, simulated: boolean): Promise<Hold | null> {
    const column = columnOf(simulated);
    return this.#in(s, async (db) => {
      await db.query("INSERT INTO ai_usage (tenant_id, region_id, country_code, day) VALUES ($1,$2,$3,(now() AT TIME ZONE 'UTC')::date) ON CONFLICT DO NOTHING", [s.tenantId, s.regionId, s.countryCode]);
      const { rows: [row] } = await db.query(
        `UPDATE ai_usage SET calls = calls + 1, ${column} = ${column} + $3::bigint
         WHERE day = (now() AT TIME ZONE 'UTC')::date AND calls < $1 AND micro_usd + simulated_micro_usd < $2::bigint AND micro_usd + simulated_micro_usd + $3::bigint <= $2::bigint
         RETURNING day::text`, [limits.callsPerDay, limits.microUsdPerDay, microUsd]);
      return row ? { day: row.day as string, microUsd, simulated } : null;
    });
  }
  async settle(s: TenantScope, hold: Hold, microUsd: bigint): Promise<void> {
    const column = columnOf(hold.simulated);
    await this.#in(s, (db) => db.query(`UPDATE ai_usage SET ${column} = ${column} + $1::bigint WHERE day = $2::date`, [microUsd - hold.microUsd, hold.day]));
  }
  read(s: TenantScope): Promise<Usage> {
    return this.#in(s, async (db) => {
      const r = (await db.query("SELECT calls, micro_usd, simulated_micro_usd FROM ai_usage WHERE day = (now() AT TIME ZONE 'UTC')::date")).rows[0];
      return r ? { calls: r.calls, microUsd: r.micro_usd, simulatedMicroUsd: r.simulated_micro_usd } : NO_USAGE;
    });
  }
}
