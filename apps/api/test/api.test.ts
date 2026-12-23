import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import { DISCLAIMER } from "@ledger/domain";
import { Bulkhead, Busy } from "../src/password.ts";
import { seedAccount } from "../src/seed.ts";
import { buildServer } from "../src/server.ts";

const PASSWORD = "synthetic pass phrase";
const fixture = (f: string) => readFile(new URL(`../../../evals/fixtures/${f}`, import.meta.url));
let db: Awaited<ReturnType<typeof createTestDatabase>>;
let server: ReturnType<typeof buildServer>;
let storage: string;
const token: Record<string, string> = {};

type Reply = { status: number; body: any };
async function call(method: "GET" | "POST" | "DELETE", url: string, who: string | null, payload?: object | Buffer, headers: Record<string, string> = {}): Promise<Reply> {
  const r = await server.inject({ method, url, ...(payload ? { payload } : {}), headers: { ...(who ? { authorization: `Bearer ${token[who]}` } : {}), ...(Buffer.isBuffer(payload) ? { "content-type": "application/octet-stream" } : {}), ...headers } });
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
}
const upload = (who: string, name: string, bytes: Buffer) => call("POST", "/v1/documents", who, bytes, { "x-file-name": name });
const fieldsOf = (l: any) => ({ date: l.date, description: l.description, direction: l.direction, amount: l.amount, currency: l.currency });

before(async () => {
  db = await createTestDatabase("api");
  storage = await mkdtemp(join(tmpdir(), "ledger-storage-"));
  server = buildServer({ app: db.app, extractor: db.extractor, providers: [new MockProvider()], storageDir: storage, now: () => new Date("2026-12-23T12:00:00Z"), limits: { callsPerDay: 12, microUsdPerDay: 10_000_000n } });
  for (const [who, country] of [["eg", "EG"], ["eg2", "EG"], ["gb", "GB"]] as const) {
    const a = await seedAccount(db, country, `${who}@example.test`, PASSWORD);
    if (who === "eg") await seedAccount(db, "EG", "viewer@example.test", PASSWORD, "viewer", a.scope.tenantId);
    for (const [name, email] of who === "eg" ? [["eg", a.email], ["viewer", "viewer@example.test"]] : [[who, a.email]]) {
      token[name!] = (await call("POST", "/v1/sessions", null, { email, password: PASSWORD })).body.token;
    }
  }
});
after(async () => { await server.close(); await db.close(); await rm(storage, { recursive: true, force: true }); });

let extraction: any, documentId: string, entryId: string;

test("passwords are stored as Argon2id, and a wrong one is refused", async () => {
  // The test owner is a superuser, so it sees past row security.
  const { rows } = await db.owner.query("SELECT password_hash FROM users");
  assert.equal(rows.length, 4);
  for (const r of rows) assert.match(r.password_hash, /^\$argon2id\$/);
  for (const email of ["eg@example.test", "nobody@example.test"]) {
    assert.equal((await call("POST", "/v1/sessions", null, { email, password: "wrong" })).status, 401);
  }
});
test("the hashing gate turns work away once its queue is full", async () => {
  const gate = new Bulkhead(1, 1);
  let free = () => {};
  const first = gate.run(() => new Promise<void>((r) => { free = r; }));
  const second = gate.run(async () => "queued");
  await assert.rejects(gate.run(async () => 1), Busy);
  free();
  await first;
  assert.equal(await second, "queued");
  assert.equal(await gate.run(async () => "free again"), "free again");
});
test("no token, a made-up token, or a token moved to another country: 401", async () => {
  token.forged = token.eg!.replace("EG.", "GB.");
  token.fake = token.eg!.slice(0, -4) + "AAAA";
  assert.equal((await call("GET", "/v1/entries", null)).status, 401);
  assert.equal((await call("GET", "/v1/entries", "forged")).status, 401);
  assert.equal((await call("GET", "/v1/entries", "fake")).status, 401);
});
test("upload: accepted, then refused as a duplicate, then allowed for someone else", async () => {
  const bytes = await fixture("d04-arabic.csv");
  const first = await upload("eg", "d04-arabic.csv", bytes);
  assert.equal(first.status, 201);
  assert.equal(first.body.deleteAfter, "2032-12-31");
  documentId = first.body.documentId;
  const again = await upload("eg", "renamed.csv", bytes);
  assert.deepEqual([again.status, again.body.error.code, again.body.documentId], [409, "DUPLICATE", documentId]);
  assert.equal((await upload("eg2", "d04-arabic.csv", bytes)).status, 201);
});
test("upload: a disguised program is refused and nothing is left behind", async () => {
  const r = await upload("eg", "invoice.pdf", Buffer.from([0x4d, 0x5a, 0x90, 0]));
  assert.deepEqual([r.status, r.body.error.code], [422, "UNKNOWN_TYPE"]);
  const files = (await readdir(storage, { recursive: true, withFileTypes: true })).filter((f) => f.isFile());
  assert.equal(files.length, 2);
  assert.ok(files.every((f) => f.parentPath.includes("ledger-me-central-documents")));
});
test("extraction is a proposal that names its reader and marks its cost as simulated", async () => {
  const r = await call("POST", `/v1/documents/${documentId}/extract`, "eg");
  assert.equal(r.status, 201);
  extraction = r.body;
  assert.deepEqual([extraction.mode, extraction.costSimulated, extraction.extraction.lines.length], ["mock", true, 3]);
  assert.equal((await call("GET", "/v1/entries", "eg")).body.entries.length, 0);
  assert.equal((await call("GET", "/v1/set-aside", "eg")).body.receipts, "0.00");
});
test("another tenant or country cannot use these ids", async () => {
  for (const who of ["eg2", "gb"]) {
    assert.equal((await call("POST", `/v1/documents/${documentId}/extract`, who)).status, 404);
    assert.equal((await call("POST", `/v1/extractions/${extraction.extractionId}/lines/0/confirm`, who, fieldsOf(extraction.extraction.lines[0]))).status, 404);
  }
});
test("a viewer can look and cannot write", async () => {
  assert.equal((await call("GET", "/v1/entries", "viewer")).status, 200);
  assert.equal((await call("POST", `/v1/extractions/${extraction.extractionId}/lines/0/confirm`, "viewer", fieldsOf(extraction.extraction.lines[0]))).status, 403);
});
test("locking straight from an extraction is not possible", async () => {
  assert.equal((await call("POST", "/v1/entries", "eg", { confirmationId: extraction.extractionId })).status, 404);
  assert.equal((await call("POST", "/v1/entries", "eg", { extractionId: extraction.extractionId })).status, 400);
});
test("extra fields such as a home amount or an approval are refused", async () => {
  const r = await call("POST", `/v1/extractions/${extraction.extractionId}/lines/0/confirm`, "eg", { ...fieldsOf(extraction.extraction.lines[0]), approved: true });
  assert.equal(r.status, 400);
});
test("confirm, give a rate, lock: the engine sets the home amount", async () => {
  const path = `/v1/extractions/${extraction.extractionId}/lines/0/confirm`;
  assert.equal((await call("POST", path, "eg", { ...fieldsOf(extraction.extraction.lines[0]), amount: "1850.001" })).body.error.code, "BAD_AMOUNT");
  const c = await call("POST", path, "eg", { ...fieldsOf(extraction.extraction.lines[0]), amount: "1800.00" });
  assert.deepEqual([c.status, c.body.edited], [201, ["amount"]]);
  assert.equal((await call("POST", path, "eg", fieldsOf(extraction.extraction.lines[0]))).status, 409);
  assert.equal((await call("POST", "/v1/entries", "eg", { confirmationId: c.body.confirmationId })).body.error.code, "RATE_NEEDED");
  const fx = await call("POST", "/v1/fx-snapshots", "eg", { base: "USD", rate: "50.125", source: "SAMPLE", isSample: true, asOf: "2026-11-02T00:00:00Z" });
  const e = await call("POST", "/v1/entries", "eg", { confirmationId: c.body.confirmationId, fxId: fx.body.fxId });
  assert.deepEqual([e.status, e.body.home], [201, { amount: "90225.00", currency: "EGP" }]);
  entryId = e.body.entryId;
  assert.equal((await call("POST", "/v1/entries", "eg", { confirmationId: c.body.confirmationId, fxId: fx.body.fxId })).status, 409);
});
test("the set-aside counts locked entries, adds up, and carries the disclaimer", async () => {
  const { body } = await call("GET", "/v1/set-aside", "eg");
  assert.equal(body.disclaimer, DISCLAIMER);
  assert.equal(body.receipts, "90225.00");
  const cents = (s: string) => BigInt(s.replace(".", ""));
  assert.equal(body.buckets.reduce((t: bigint, b: any) => t + cents(b.amount), 0n), cents(body.setAside));
  assert.equal(cents(body.setAside) + cents(body.yours), cents(body.profit));
});
test("a correction adds an entry, and only the newest counts", async () => {
  const c = await call("POST", "/v1/confirmations", "eg", { date: "2026-11-02", description: "corrected", direction: "in", amount: "100.00", currency: "EGP" });
  const e = await call("POST", "/v1/entries", "eg", { confirmationId: c.body.confirmationId, correctsEntryId: entryId });
  assert.equal(e.status, 201);
  assert.equal((await call("GET", "/v1/entries", "eg")).body.entries.length, 2);
  assert.equal((await call("GET", "/v1/set-aside", "eg")).body.receipts, "100.00");
  assert.equal((await call("GET", "/v1/entries", "eg2")).body.entries.length, 0);
});
test("the audit names the person and the reader", async () => {
  const { events } = (await call("GET", "/v1/audit", "eg")).body;
  assert.deepEqual(events.map((e: any) => [e.action, e.actor_kind, e.assisted_by]).reverse(), [
    ["fields.confirmed", "human", "offline-mock"], ["entry.locked", "human", "offline-mock"], ["fields.confirmed", "human", null], ["entry.corrected", "human", null]]);
});
test("the daily limit is kept in the database and stops further calls", async () => {
  for (let i = 0; i < 14; i++) await call("POST", `/v1/documents/${(await upload("gb", "a.csv", Buffer.from(`Date,Description,Amount,Currency\n2026-01-0${(i % 9) + 1},x${i},5.00,GBP`))).body.documentId}/extract`, "gb");
  const usage = (await call("GET", "/v1/usage", "gb")).body;
  assert.equal(usage.calls, 12);
  assert.equal(usage.microUsd, "0");
  assert.ok(BigInt(usage.simulatedMicroUsd) > 0n);
});
test("deadlines carry a source", async () => {
  const { deadlines } = (await call("GET", "/v1/deadlines", "gb")).body;
  assert.equal(deadlines[0].date, "2027-01-31");
  assert.match(deadlines[0].source.url, /^https:\/\/www\.gov\.uk\//);
});
test("deleting an account clears the person, ends the session and keeps the ledger", async () => {
  assert.equal((await call("POST", "/v1/me/close", "eg", { password: "wrong" })).status, 401);
  assert.equal((await call("POST", "/v1/me/close", "eg", { password: PASSWORD })).status, 204);
  assert.equal((await call("GET", "/v1/entries", "eg")).status, 401);
  assert.equal((await call("GET", "/v1/entries", "viewer")).body.entries.length, 2);
});
