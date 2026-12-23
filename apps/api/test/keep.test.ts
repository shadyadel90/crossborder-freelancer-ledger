import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import { RESIDENCY } from "@ledger/files";
import { sweep } from "../src/keep.ts";
import { seedAccount } from "../src/seed.ts";
import { buildServer } from "../src/server.ts";

const PASSWORD = "synthetic pass phrase";
let db: Awaited<ReturnType<typeof createTestDatabase>>, server: ReturnType<typeof buildServer>, storage: string, token: string;
const fixture = (f: string) => readFile(new URL(`../../../evals/fixtures/${f}`, import.meta.url));
const call = async (method: "GET" | "POST", url: string, payload?: object | Buffer, headers: Record<string, string> = {}) => {
  const r = await server.inject({ method, url, ...(payload ? { payload } : {}), headers: { authorization: `Bearer ${token}`, ...(Buffer.isBuffer(payload) ? { "content-type": "application/octet-stream" } : {}), ...headers } });
  return { status: r.statusCode, body: r.body.startsWith("{") ? r.json() : r.body };
};
const files = async () => (await readdir(storage, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => f.name);
/** A page that arrived years ago. The date is set by the owner of the database, because nothing in the product can move it. */
async function add(name: string, past: boolean) {
  const id = (await call("POST", "/v1/documents", await fixture(name), { "x-file-name": name })).body.documentId as string;
  await call("POST", `/v1/documents/${id}/extract`);
  if (past) await db.owner.query("UPDATE documents SET delete_after = current_date - 1 WHERE document_id = $1", [id]);
  return id;
}
before(async () => {
  db = await createTestDatabase("keep"); storage = await mkdtemp(join(tmpdir(), "ledger-keep-"));
  server = buildServer({ app: db.app, extractor: db.extractor, providers: [new MockProvider()], storageDir: storage });
  const a = await seedAccount(db, "GB", "keep@example.test", PASSWORD);
  token = (await server.inject({ method: "POST", url: "/v1/sessions", payload: { email: a.email, password: PASSWORD } })).json().token;
});
after(async () => { await server.close(); await db.close(); await rm(storage, { recursive: true, force: true }); });

test("a page past its date loses its file, its text and its trace, and its entries stay", async () => {
  const old = await add("d08-statement-gbp.pdf", true), fresh = await add("d03-messy-gbp.csv", false);
  const { reading } = (await call("GET", `/v1/documents/${old}`)).body, l = reading.lines[0];
  await call("POST", `/v1/extractions/${reading.extractionId}/lines/0/lock`, { date: l.date, description: l.description, direction: l.direction, amount: l.amount, currency: l.currency });
  assert.equal((await files()).length, 6);
  assert.equal((await sweep(db.keeper, storage)).pages, 1);
  assert.equal((await files()).length, 3, "only the newer page is left");
  assert.equal((await call("GET", `/v1/documents/${old}/page`)).body.error.code, "FILE_DELETED");
  const page = (await call("GET", `/v1/documents/${old}`)).body;
  assert.deepEqual([page.deleted, page.reading.text, page.reading.trace], [true, "", []]);
  assert.equal((await call("GET", "/v1/entries")).body.entries.length, 1);
  assert.equal((await call("GET", `/v1/documents/${fresh}/page`)).status, 200);
  const last = (await call("GET", "/v1/audit")).body.events[0];
  assert.deepEqual([last.action, last.actorKind, last.subjectId], ["page.deleted", "system", old]);
  assert.equal((await call("GET", "/v1/audit/check")).body.intact, true);
  assert.equal((await sweep(db.keeper, storage)).pages, 0, "a second run finds nothing");
});
test("a run that stopped after the file was gone is finished by the next one", async () => {
  const id = await add("d11-injected-statement.pdf", true);
  const { rows: [d] } = await db.owner.query("SELECT region_id, storage_key FROM documents WHERE document_id = $1", [id]);
  await rm(join(storage, RESIDENCY[d.region_id as "eu-central"].bucket, d.storage_key));
  assert.equal((await sweep(db.keeper, storage)).pages, 1);
});
test("a page cannot be deleted before its date, whatever the program asks", async () => {
  const { rows } = await db.owner.query("SELECT document_id FROM documents WHERE state = 'accepted'");
  assert.equal(rows.length, 1);
  assert.equal((await db.keeper.query("SELECT app.page_expired($1) AS done", [rows[0].document_id])).rows[0].done, false);
  assert.equal((await db.keeper.query("SELECT document_id FROM documents")).rowCount, 0, "it cannot even see it");
  for (const t of ["users", "ledger_entries", "extractions", "audit_log", "sessions"]) await assert.rejects(db.keeper.query(`SELECT * FROM ${t}`), /permission denied/, t);
  await assert.rejects(db.keeper.query("UPDATE documents SET state = 'deleted'"), /permission denied/);
});
test("old sessions, invitations, counts and quarantine go, and current ones stay", async () => {
  await call("POST", "/v1/invitations");
  await db.owner.query("INSERT INTO sessions SELECT tenant_id, region_id, country_code, sha256('old'), user_id, now() - interval '1 minute' FROM users");
  await db.owner.query("SET session_replication_role = replica; INSERT INTO invitations SELECT tenant_id, region_id, country_code, sha256('old'), user_id, now() - interval '9 days', now() - interval '2 days' FROM users; RESET session_replication_role");
  await db.owner.query("INSERT INTO sign_in_attempts VALUES (sha256('old'), 3, now() - interval '2 days', now() - interval '2 days')");
  const dir = join(storage, RESIDENCY["eu-central"].quarantine, "left"), two = new Date(Date.now() - 2 * 86_400_000);
  await mkdir(dir, { recursive: true }); await writeFile(join(dir, "old"), "x"); await utimes(join(dir, "old"), two, two); await writeFile(join(dir, "new"), "x");
  const s = await sweep(db.keeper, storage);
  assert.deepEqual([s.sessions, s.invitations, s.attempts, s.held], [1, 1, 1, 1]);
  assert.equal((await call("GET", "/v1/me")).status, 200);
  assert.equal((await db.owner.query("SELECT 1 FROM invitations")).rowCount, 1);
});
test("an upload that could not be stored leaves no file behind", async () => {
  const before = (await files()).length;
  await db.owner.query("CREATE FUNCTION refuse() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN RAISE EXCEPTION ''disk full''; END'; CREATE CONSTRAINT TRIGGER late AFTER INSERT ON documents DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION refuse()");
  const r = await call("POST", "/v1/documents", Buffer.from("Date,Amount\n2026-10-01,5.00\n"), { "x-file-name": "late.csv" });
  await db.owner.query("DROP TRIGGER late ON documents; DROP FUNCTION refuse()");
  assert.equal(r.status, 500);
  assert.equal((await files()).length, before);
});
test("a run on the wrong folder deletes nothing and says so, and the right one still finds the page", async () => {
  const id = await add("d06-no-currency.csv", true), wrong = await mkdtemp(join(tmpdir(), "ledger-wrong-"));
  const s = await sweep(db.keeper, wrong);
  assert.deepEqual([s.pages, s.missing], [0, 1]);
  assert.equal((await call("GET", `/v1/documents/${id}/page`)).status, 200);
  const right = await sweep(db.keeper, storage);
  assert.deepEqual([right.pages, right.missing], [1, 0]);
  await rm(wrong, { recursive: true });
});
