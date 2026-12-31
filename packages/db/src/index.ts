import { createHmac } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import pg from "pg";
import { countryOf } from "@ledger/domain/countries";

// bigint columns arrive as BigInt: money must never pass through a float.
pg.types.setTypeParser(20, (v) => BigInt(v));
// Dates stay as YYYY-MM-DD text, so no time zone can move them.
pg.types.setTypeParser(1082, (v) => v);

export type { PoolClient } from "pg";
export { PRINTED, printedSecret } from "./printed.ts";
export const Pool = pg.Pool;

export interface Scope {
  readonly tenantId: string;
  readonly regionId: string;
  readonly countryCode: string;
}
export type DbActor = { kind: "human"; userId: string } | { kind: "ai" } | { kind: "system" };

export const OWNER_URL = process.env.LEDGER_OWNER_URL ?? "postgres://ledger_owner@127.0.0.1:54329/postgres";
/** Where the database is. The server gets this address and no login of the owner. */
const DATABASE_URL = process.env.LEDGER_DATABASE_URL ?? OWNER_URL;

/** The roles the server works as. None of them owns a table or can pass row security. */
const ROLES = ["ledger_app", "ledger_extractor", "ledger_admin", "ledger_keeper"] as const;
/** A password for each role from one secret, so that knowing the password of one opens none of the others. Hex, so it is safe inside a statement. */
const passwordOf = (role: string) => createHmac("sha256", process.env.LEDGER_DB_SECRET!).update(role).digest("hex");

export function urlFor(role: string, database: string): string {
  const owner = new URL(OWNER_URL), url = role === owner.username ? owner : new URL(DATABASE_URL);
  if (url !== owner) { url.username = role; url.password = process.env.LEDGER_DB_SECRET ? passwordOf(role) : ""; }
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

/**
 * Looks up which workspace an email belongs to. There is no scope yet, so the only row that row
 * security shows is the one whose hash the caller sent.
 */
export async function findLogin(pool: pg.Pool, emailSha256: Buffer): Promise<{ scope: Scope; userId: string } | null> {
  const row = await findByHash(pool, "app.email_sha256", emailSha256, "SELECT tenant_id, region_id, country_code, user_id FROM logins");
  return row ? { scope: scopeOf(row), userId: row.user_id as string } : null;
}
/** The workspace an invitation leads to, found the same way. */
export async function findInvitation(pool: pg.Pool, codeSha256: Buffer): Promise<Scope | null> {
  const row = await findByHash(pool, "app.invitation_sha256", codeSha256, "SELECT tenant_id, region_id, country_code FROM invitations WHERE expires_at > now()");
  return row ? scopeOf(row) : null;
}
const scopeOf = (row: Record<string, unknown>): Scope => ({ tenantId: row.tenant_id as string, regionId: row.region_id as string, countryCode: row.country_code as string });
async function findByHash(pool: pg.Pool, setting: string, hash: Buffer, sql: string): Promise<Record<string, unknown> | undefined> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN READ ONLY");
    await db.query("SELECT set_config($1, $2, true)", [setting, hash.toString("hex")]);
    const row = (await db.query(sql)).rows[0];
    await db.query("COMMIT");
    return row;
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    db.release();
  }
}

const DIR = new URL("../migrations/", import.meta.url);
const migrations = () => readdirSync(DIR).filter((f) => f.endsWith(".sql")).sort();
export async function migrate(client: pg.Client | pg.PoolClient): Promise<string[]> {
  await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const done = new Set((await client.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
  const applied: string[] = [];
  for (const name of migrations()) {
    if (done.has(name)) continue;
    await client.query("BEGIN");
    try {
      await client.query(readFileSync(new URL(name, DIR), "utf8"));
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

const quiet = <T extends pg.Pool>(p: T) => p.on("error", () => {}); // an idle connection may be cut from the other side
const plain = (name: string) => { if (!/^[a-z][a-z0-9_]{0,62}$/.test(name)) throw new Error(`Not a plain database name: ${name}`); };

/** As the owner: makes the database when it is not there, brings its tables up to date and sets the password of each role. */
export async function prepareDatabase(name: string): Promise<void> {
  plain(name);
  const server = new pg.Client(OWNER_URL);
  await server.connect();
  try {
    if (!(await server.query("SELECT 1 FROM pg_database WHERE datname = $1", [name])).rowCount) await server.query(`CREATE DATABASE ${name}`);
  } finally { await server.end(); }
  const c = new pg.Client(urlFor(new URL(OWNER_URL).username, name));
  await c.connect();
  try {
    await migrate(c);
    if (process.env.LEDGER_DB_SECRET) for (const role of ROLES) await c.query(`ALTER ROLE ${role} PASSWORD '${passwordOf(role)}'`);
  } finally { await c.end(); }
}
/** Connects as the narrow roles and nothing else. This is all that the server uses. */
export async function connectDatabase(name: string) {
  plain(name);
  const app = new pg.Pool({ connectionString: urlFor("ledger_app", name), max: 10 });
  const extractor = new pg.Pool({ connectionString: urlFor("ledger_extractor", name), max: 2 });
  const admin = new pg.Pool({ connectionString: urlFor("ledger_admin", name), max: 3 });
  const keeper = new pg.Pool({ connectionString: urlFor("ledger_keeper", name), max: 1 });
  const all = [app, extractor, admin, keeper].map(quiet), close = async () => { await Promise.all(all.map((p) => p.end())); };
  try {
    const done = new Set((await app.query("SELECT name FROM schema_migrations")).rows.map((r) => r.name));
    if (!migrations().every((m) => done.has(m))) throw new Error("some migrations have not run");
  } catch (error) {
    await close();
    throw new Error(`The database ${name} cannot be used: ${(error as Error).message || (error as { code?: string }).code}. If its tables are behind, run npm run db:prepare`, { cause: error });
  }
  return { name, app, extractor, admin, keeper, close };
}
/** Both, with a connection of the owner, for commands and tests. */
export async function openDatabase(name: string) {
  await prepareDatabase(name);
  const db = await connectDatabase(name), owner = quiet(new pg.Pool({ connectionString: urlFor(new URL(OWNER_URL).username, name), max: 2 }));
  return { ...db, owner, async close() { await Promise.all([owner.end(), db.close()]); } };
}
export type Database = Awaited<ReturnType<typeof openDatabase>>;

async function drop(name: string) {
  const admin = new pg.Client(OWNER_URL);
  await admin.connect();
  try { await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); } finally { await admin.end(); }
}
/** A fresh, migrated database for one test file. */
export async function createTestDatabase(label: string): Promise<Database> {
  const name = `ledger_test_${label}_${process.pid}`;
  await drop(name);
  const db = await openDatabase(name);
  return { ...db, async close() { await db.close(); await drop(name); } };
}

/** Makes the tenant and its workspace, inside the scope that names them. */
export async function createWorkspace(db: pg.Pool | pg.PoolClient, scope: Scope, name = "Synthetic tenant"): Promise<void> {
  await db.query("INSERT INTO tenants VALUES ($1, $2) ON CONFLICT DO NOTHING", [scope.tenantId, name]);
  await db.query("INSERT INTO workspaces VALUES ($1, $2, $3, $4)",
    [scope.tenantId, scope.regionId, scope.countryCode, `${countryOf(scope.countryCode).continent}.${scope.countryCode.toLowerCase()}.main`]);
}
