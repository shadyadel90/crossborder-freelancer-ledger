import type pg from "pg";
import { type QuotaLimits, type QuotaStore, type TenantScope, type Usage, NO_USAGE } from "@ledger/ai";
import { type PoolClient, withScope } from "@ledger/db";

/** Counts calls in PostgreSQL, in one statement, so parallel requests cannot pass the limit. */
export class PgQuotaStore implements QuotaStore {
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
