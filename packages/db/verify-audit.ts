/** Walks the audit chain of every workspace in a database. Ends with 1 when one is broken. */
import pg from "pg";
import { urlFor, OWNER_URL } from "./src/index.ts";

const name = process.argv[2] ?? process.env.LEDGER_DATABASE ?? "ledger_local";
const db = new pg.Client(urlFor(new URL(OWNER_URL).username, name));
await db.connect();
let broken = 0, events = 0n;
const { rows } = await db.query("SELECT tenant_id, region_id, country_code FROM workspaces ORDER BY 1, 2, 3");
for (const w of rows) {
  await db.query("SELECT set_config('app.tenant_id', $1, false), set_config('app.region_id', $2, false), set_config('app.country_code', $3, false)", [w.tenant_id, w.region_id, w.country_code]);
  const r = (await db.query("SELECT * FROM app.verify_audit()")).rows[0];
  events += r.events;
  if (r.broken_at !== null) { broken++; console.log(`BROKEN  ${w.country_code} ${w.tenant_id} at event ${r.broken_at}`); }
}
await db.end();
console.log(`${name}: ${rows.length} workspaces, ${events} events, ${broken ? `${broken} broken` : "every chain fits"}`);
process.exit(broken ? 1 : 0);
