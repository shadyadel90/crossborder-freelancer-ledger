import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase, withScope } from "@ledger/db";
import { fill } from "../bench/fill.ts";
import { seedAccount } from "../src/seed.ts";
import { buildServer } from "../src/server.ts";

const PASSWORD = "synthetic pass phrase";
let db: Awaited<ReturnType<typeof createTestDatabase>>, server: ReturnType<typeof buildServer>, me: Awaited<ReturnType<typeof seedAccount>>, token: string;
const asked: { sql: string; values: unknown[] }[] = [];
before(async () => {
  db = await createTestDatabase("speed");
  // Keeps every question the routes ask, so that the same one can be put to EXPLAIN. A copy of the SQL here would drift from the real one.
  const connect = db.app.connect.bind(db.app);
  db.app.connect = (async (...given: []) => { if (given.length) return connect(...given); const c = await connect(); return { release: () => c.release(), query: (sql: string, values: unknown[] = []) => { asked.push({ sql, values }); return c.query(sql, values as never); } }; }) as unknown as typeof db.app.connect;
  server = buildServer({ app: db.app, extractor: db.extractor, providers: [new MockProvider()], storageDir: "/nowhere" });
  const other = await seedAccount(db, "EG", "other@example.test", PASSWORD);
  me = await seedAccount(db, "EG", "big@example.test", PASSWORD);
  await fill(db, other.scope, other.userId, { pages: 1_500, lines: 10, entries: 12_000 });
  await fill(db, me.scope, me.userId, { pages: 120, lines: 10, entries: 900 });
  await db.owner.query("ANALYZE");
  token = (await server.inject({ method: "POST", url: "/v1/sessions", payload: { email: me.email, password: PASSWORD } })).json().token;
});
after(async () => { await server.close(); await db.close(); });

interface Plan { "Node Type": string; "Relation Name"?: string; "Actual Rows": number; "Actual Loops": number; Plans?: Plan[] }
const nodes = (p: Plan): Plan[] => [p, ...(p.Plans ?? []).flatMap(nodes)];
async function plansOf(url: string): Promise<Plan[]> {
  asked.length = 0;
  const r = await server.inject({ method: "GET", url, headers: { authorization: `Bearer ${token}` } });
  assert.equal(r.statusCode, 200, r.body.slice(0, 200));
  const out: Plan[] = [];
  for (const q of asked.filter((x) => /^\s*(SELECT|WITH)/.test(x.sql) && !x.sql.includes("set_config")).slice()) {
    const { rows } = await withScope(db.app, me.scope, { kind: "human", userId: me.userId }, (c) => c.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${q.sql}`, q.values));
    out.push(...nodes(rows[0]["QUERY PLAN"][0].Plan));
  }
  return out;
}
const read = (plans: Plan[]) => plans.filter((p) => p["Relation Name"]).reduce((n, p) => n + p["Actual Rows"] * p["Actual Loops"], 0);

for (const [name, url, most] of [["the ledger", "/v1/entries", 700], ["the list of pages", "/v1/documents", 60], ["the history", "/v1/audit", 200]] as const) {
  test(`one screen of ${name} reads one screen of rows, however long it is`, async () => {
    const plans = await plansOf(url), n = read(plans);
    assert.ok(n <= most, `${n} rows read, at most ${most}: ${plans.map((p) => `${p["Node Type"]} ${p["Relation Name"] ?? ""} ${p["Actual Rows"]}x${p["Actual Loops"]}`).join("; ")}`);
  });
}
// The other workspace is ten times larger, so a plan that reads the whole table is a mistake and not a shortcut.
test("no screen walks through another workspace to find its own rows", async () => {
  for (const url of ["/v1/overview", "/v1/set-aside", "/v1/entries", "/v1/documents", "/v1/audit"]) {
    const walks = (await plansOf(url)).filter((p) => p["Node Type"] === "Seq Scan" && ["ledger_entries", "confirmations", "extractions", "documents", "fx_snapshots"].includes(p["Relation Name"]!));
    assert.deepEqual(walks.map((p) => p["Relation Name"]), [], url);
  }
});
test("the numbers a page keeps about itself match its readings and its entries", async () => {
  const { rows } = await db.owner.query(`SELECT d.document_id FROM documents d LEFT JOIN LATERAL (SELECT extraction_id, jsonb_array_length(proposal->'lines') AS lines FROM extractions x WHERE x.document_id = d.document_id ORDER BY seq DESC LIMIT 1) x ON true
    WHERE d.reading_id IS DISTINCT FROM x.extraction_id OR d.lines IS DISTINCT FROM x.lines OR d.lines_done <> (SELECT count(*) FROM confirmations c WHERE c.extraction_id = x.extraction_id)`);
  assert.equal(rows.length, 0);
});
test("an entry copies its date and amount from what was confirmed, whatever the caller sends", async () => {
  const s = me.scope, k = [s.tenantId, s.regionId, s.countryCode];
  const entry = await withScope(db.app, s, { kind: "human", userId: me.userId }, async (c) => {
    const id = (await c.query("INSERT INTO confirmations (tenant_id, region_id, country_code, confirmed_by, entry_date, description, direction, amount_minor, currency) VALUES ($1,$2,$3,$4,'2026-11-03','x','in',500,'EGP') RETURNING confirmation_id", [...k, me.userId])).rows[0].confirmation_id;
    const fx = (await c.query("INSERT INTO fx_snapshots (tenant_id, region_id, country_code, base, quote, rate_digits, rate_scale, source, is_sample, as_of) VALUES ($1,$2,$3,'EGP','EGP',1,0,'IDENTITY',false,now()) RETURNING fx_id", k)).rows[0].fx_id;
    return (await c.query("INSERT INTO ledger_entries (tenant_id, region_id, country_code, confirmation_id, fx_id, home_minor, home_currency, locked_by, entry_date, direction, amount_minor, currency) VALUES ($1,$2,$3,$4,$5,500,'EGP',$6,'2020-01-01','out',9,'USD') RETURNING entry_date, direction, amount_minor, currency", [...k, id, fx, me.userId])).rows[0];
  });
  assert.deepEqual(entry, { entry_date: "2026-11-03", direction: "in", amount_minor: 500n, currency: "EGP" });
});
