import { readFileSync, readdirSync } from "node:fs";
import pg from "pg";

// bigint columns arrive as BigInt: money must never pass through a float.
pg.types.setTypeParser(20, (v) => BigInt(v));
// Dates stay as YYYY-MM-DD text, so no time zone can move them.
pg.types.setTypeParser(1082, (v) => v);

export type { PoolClient } from "pg";
export const Pool = pg.Pool;

export interface Scope {
  readonly tenantId: string;
  readonly regionId: string;
  readonly countryCode: string;
}
export type DbActor = { kind: "human"; userId: string } | { kind: "ai" } | { kind: "system" };

export const OWNER_URL = process.env.LEDGER_OWNER_URL ?? "postgres://ledger_owner@127.0.0.1:54329/postgres";

export function urlFor(role: string, database: string): string {
  const url = new URL(OWNER_URL);
  url.username = role;
  url.pathname = `/${database}`;
  return url.toString();
}

/**
 * Runs work in one transaction with its scope set. `set_config(..., true)` lasts until the
 * transaction ends, so a pooled connection cannot carry one tenant's scope to the next caller.
 */
export async function withScope<T>(
  pool: pg.Pool, scope: Scope, actor: DbActor, work: (db: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query(
      `SELECT set_config('app.tenant_id', $1, true), set_config('app.region_id', $2, true),
              set_config('app.country_code', $3, true), set_config('app.actor_kind', $4, true),
              set_config('app.user_id', $5, true)`,
      [scope.tenantId, scope.regionId, scope.countryCode, actor.kind, actor.kind === "human" ? actor.userId : ""],
    );
    const result = await work(db);
    await db.query("COMMIT");
    return result;
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}

export async function migrate(client: pg.Client | pg.PoolClient): Promise<string[]> {
  const dir = new URL("../migrations/", import.meta.url);
  await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const done = new Set((await client.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  const applied: string[] = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(name)) continue;
    await client.query("BEGIN");
    try {
      await client.query(readFileSync(new URL(name, dir), "utf8"));
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
    applied.push(name);
  }
  return applied;
}

/** A fresh, migrated database for one test file. */
export async function createTestDatabase(label: string) {
  const name = `ledger_test_${label}_${process.pid}`;
  const admin = new pg.Client(OWNER_URL);
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name}`);
  await admin.query(`CREATE DATABASE ${name}`);
  const owner = new pg.Pool({ connectionString: urlFor(new URL(OWNER_URL).username, name), max: 2 });
  const c = await owner.connect();
  try { await migrate(c); } finally { c.release(); }
  const app = new pg.Pool({ connectionString: urlFor("ledger_app", name), max: 4 });
  const extractor = new pg.Pool({ connectionString: urlFor("ledger_extractor", name), max: 2 });
  for (const p of [owner, app, extractor]) p.on("error", () => {}); // the forced drop below may cut an idle connection
  return {
    name, owner, app, extractor,
    async close() {
      await Promise.all([owner.end(), app.end(), extractor.end()]);
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      await admin.end();
    },
  };
}

export async function createWorkspace(owner: pg.Pool, scope: Scope, name = "Synthetic tenant"): Promise<void> {
  const continent = { EG: "africa", GB: "europe", US: "north_america" }[scope.countryCode] ?? "other";
  await owner.query("INSERT INTO tenants VALUES ($1, $2) ON CONFLICT DO NOTHING", [scope.tenantId, name]);
  await owner.query("INSERT INTO workspaces VALUES ($1, $2, $3, $4)",
    [scope.tenantId, scope.regionId, scope.countryCode, `${continent}.${scope.countryCode.toLowerCase()}.main`]);
}
