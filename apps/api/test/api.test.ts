import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import { DISCLAIMER } from "@ledger/domain";
import { RESIDENCY } from "@ledger/files";
import { Bulkhead, Busy } from "@ledger/files/bulkhead";
import { csvCell } from "../src/entries.ts";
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
  server = buildServer({ app: db.app, extractor: db.extractor, providers: [new MockProvider()], storageDir: storage, now: () => new Date("2026-12-23T12:00:00Z"), limits: { callsPerDay: 20, microUsdPerDay: 10_000_000n } });
  for (const [who, country] of [["eg", "EG"], ["eg2", "EG"], ["gb", "GB"], ["us", "US"]] as const) {
    const a = await seedAccount(db, country, `${who}@example.test`, PASSWORD);
    if (who === "eg") await seedAccount(db, "EG", "viewer@example.test", PASSWORD, "viewer", a.scope.tenantId);
    for (const [name, email] of who === "eg" ? [["eg", a.email], ["viewer", "viewer@example.test"]] : [[who, a.email]]) {
      token[name!] = (await call("POST", "/v1/sessions", null, { email, password: PASSWORD })).body.token;
    }
  }
});
after(async () => { await server.close(); await db.close(); await rm(storage, { recursive: true, force: true }); });

const RATE = { rate: "50.125", source: "SAMPLE", asOf: "2026-11-02" };
const lineUrl = (extractionId: string, line = 0) => `/v1/extractions/${extractionId}/lines/${line}/lock`;
const read = async (who: string, documentId: string) => (await call("POST", `/v1/documents/${documentId}/extract`, who)).body;
let extraction: any, documentId: string, entryId: string;

test("passwords are stored as Argon2id, and a wrong one is refused", async () => {
  // The test owner is a superuser, so it sees past row security.
  const { rows } = await db.owner.query("SELECT password_hash FROM users");
  assert.equal(rows.length, 5);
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
    for (const path of ["", "/page"]) assert.equal((await call("GET", `/v1/documents/${documentId}${path}`, who)).status, 404);
    assert.equal((await call("POST", lineUrl(extraction.extractionId), who, { ...fieldsOf(extraction.extraction.lines[0]), rate: RATE })).status, 404);
  }
});
test("a viewer can look and cannot write", async () => {
  for (const path of ["/v1/entries", "/v1/documents", `/v1/documents/${documentId}`, "/v1/overview"]) assert.equal((await call("GET", path, "viewer")).status, 200, path);
  const fields = fieldsOf(extraction.extraction.lines[0]);
  for (const path of [lineUrl(extraction.extractionId), "/v1/entries", `/v1/documents/${documentId}/extract`]) assert.equal((await call("POST", path, "viewer", path.endsWith("extract") ? undefined : { ...fields, rate: RATE })).status, 403, path);
});
test("locking needs every field from the person, not a pointer to what was read", async () => {
  for (const body of [{}, { approved: true }, { ...fieldsOf(extraction.extraction.lines[0]), approved: true }, { ...fieldsOf(extraction.extraction.lines[0]), home: "1.00" }]) {
    assert.equal((await call("POST", lineUrl(extraction.extractionId), "eg", body)).status, 400, JSON.stringify(body));
  }
});
test("a preview shows the amount and the change to the set-aside, and stores nothing", async () => {
  const p = await call("POST", "/v1/preview", "eg", { ...fieldsOf(extraction.extraction.lines[0]), amount: "1800.00", rate: RATE });
  assert.deepEqual([p.status, p.body.home, p.body.taxYear], [200, { amount: "90225.00", currency: "EGP" }, 2026]);
  assert.equal(p.body.change.amount, p.body.setAside.amount, "the first income of the year");
  assert.equal((await call("GET", "/v1/entries", "eg")).body.entries.length, 0);
});
test("lock a line: the fields, the rate and the entry are stored together or not at all", async () => {
  const url = lineUrl(extraction.extractionId), fields = { ...fieldsOf(extraction.extraction.lines[0]), amount: "1800.00" };
  const stored = async () => (await db.owner.query("SELECT (SELECT count(*) FROM confirmations) + (SELECT count(*) FROM fx_snapshots) + (SELECT count(*) FROM ledger_entries) AS n")).rows[0].n;
  const before = await stored();
  const refusals: [object, string][] = [[{ ...fields, amount: "1850.001", rate: RATE }, "BAD_AMOUNT"], [{ ...fields, date: "2026-12-24", rate: RATE }, "FUTURE_DATE"], [fields, "RATE_NEEDED"],
    [{ ...fields, rate: { ...RATE, rate: "0" } }, "BAD_RATE"], [{ ...fields, rate: { ...RATE, source: "  " } }, "RATE_SOURCE"], [{ ...fields, rate: { ...RATE, asOf: "2027-01-01" } }, "BAD_RATE_DATE"]];
  for (const [body, code] of refusals) assert.deepEqual([(await call("POST", url, "eg", body)).body.error.code], [code]);
  assert.equal(await stored(), before);
  const e = await call("POST", url, "eg", { ...fields, rate: RATE });
  assert.deepEqual([e.status, e.body.home, e.body.edited], [201, { amount: "90225.00", currency: "EGP" }, ["amount"]]);
  entryId = e.body.entryId;
  assert.equal((await call("POST", url, "eg", { ...fields, rate: RATE })).status, 409);
});
test("a page with a locked line is not read again, and an old reading cannot be used", async () => {
  assert.deepEqual((await call("POST", `/v1/documents/${documentId}/extract`, "eg")).body.error.code, "PAGE_SETTLED");
  const other = (await upload("gb", "twice.csv", Buffer.from("Date,Description,Amount,Currency\n2026-05-01,twice,5.00,GBP"))).body.documentId;
  const first = await read("gb", other), second = await read("gb", other), fields = fieldsOf(second.extraction.lines[0]);
  assert.equal((await call("POST", lineUrl(first.extractionId), "gb", fields)).body.error.code, "OLD_READING");
  assert.equal((await call("POST", lineUrl(second.extractionId), "gb", fields)).status, 201);
});
test("reading a page and locking its line at the same moment never counts the money twice", async () => {
  for (let i = 0; i < 8; i++) {
    const d = (await upload("us", `race${i}.csv`, Buffer.from(`Date,Description,Amount,Currency\n2026-05-01,race ${i},${5 + i}.00,USD`))).body.documentId;
    const one = await read("us", d), fields = fieldsOf(one.extraction.lines[0]);
    const [, again] = await Promise.all([call("POST", lineUrl(one.extractionId), "us", fields), read("us", d)]);
    if (again.extractionId) await call("POST", lineUrl(again.extractionId), "us", fields);
    const n = (await db.owner.query("SELECT count(*)::int n FROM confirmations JOIN extractions USING (extraction_id) WHERE document_id = $1", [d])).rows[0].n;
    assert.equal(n, 1);
  }
});
test("a page can be opened again later: its lines, what is done, its text and how it was read", async () => {
  const { body } = await call("GET", `/v1/documents/${documentId}`, "eg");
  assert.deepEqual([body.fileName, body.reading.extractionId, body.reading.lines[0].entryId, body.reading.lines[1].entryId], ["d04-arabic.csv", extraction.extractionId, entryId, null]);
  assert.equal(body.reading.text, String(await fixture("d04-arabic.csv")).replace(/^\uFEFF/, ""));
  assert.ok(body.reading.trace.some((s: any) => s.stage === "grounding"));
  const list = (await call("GET", "/v1/documents", "eg")).body;
  assert.deepEqual([list.documents[0].lines, list.documents[0].done, list.next], [3, 1, null]);
});
test("a page is shown as a picture or as text, never as the original PDF", async () => {
  const pdf = (await upload("gb", "كشف.pdf", await fixture("d08-statement-gbp.pdf"))).body.documentId;
  const get = (url: string) => server.inject({ url, headers: { authorization: `Bearer ${token.gb}` } });
  const r = await get(`/v1/documents/${pdf}/page`);
  assert.deepEqual([r.statusCode, r.headers["content-type"], r.rawPayload.subarray(1, 4).toString()], [200, "image/png", "PNG"]);
  assert.match(String(r.headers["content-security-policy"]), /sandbox/);
  assert.equal((await get(`/v1/documents/${pdf}/page?page=30`)).statusCode, 404);
});
test("an entry by hand, for a page nothing could be read from", async () => {
  const e = await call("POST", "/v1/entries", "eg", { date: "2026-10-01", description: "typed in", direction: "out", amount: "250.00", currency: "EGP" });
  assert.deepEqual([e.status, e.body.home.amount, e.body.rate], [201, "250.00", "1"]);
});
test("an entry sent again after a lost answer is stored once", async () => {
  const entry = { key: "7b0f6f0e-3c5b-4d8e-9a11-000000000001", date: "2026-10-02", description: "sent twice", direction: "out", amount: "9.00", currency: "GBP" };
  const both = await Promise.all([call("POST", "/v1/entries", "gb", entry), call("POST", "/v1/entries", "gb", entry)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  assert.equal(both.find((r) => r.status === 409)!.body.error.code, "ALREADY_DONE");
  const { entryId: id } = both.find((r) => r.status === 201)!.body;
  assert.equal((await call("GET", `/v1/entries/${id}`, "gb")).body.description, "sent twice");
  assert.equal((await call("GET", `/v1/entries/${id}`, "us")).status, 404, "nobody else's");
});
test("an upload is answered only once it is stored, so the next request finds it", async () => {
  const pool = db.app, connect = pool.connect.bind(pool);
  // Makes the commit of the upload slow, the way a busy disk does.
  pool.connect = (async () => {
    const c = await connect();
    let stores = false;
    return { release: () => c.release(), query: async (...a: [string]) => {
      if (a[0].includes("INSERT INTO documents")) stores = true;
      if (a[0] === "COMMIT" && stores) await new Promise((r) => setTimeout(r, 300));
      return c.query(...a);
    } };
  }) as unknown as typeof pool.connect;
  try {
    const up = await upload("gb", "slow.csv", Buffer.from("Date,Description,Amount,Currency\n2026-10-02,slow disk,5.00,GBP\n"));
    assert.equal((await call("POST", `/v1/documents/${up.body.documentId}/extract`, "gb")).status, 201);
  } finally { pool.connect = connect as typeof pool.connect; }
});
test("a file over the limit is refused with a reason", async () => {
  const r = await upload("gb", "big.pdf", Buffer.alloc(11 * 1024 * 1024 + 1));
  assert.deepEqual([r.status, r.body.error.code], [413, "TOO_LARGE"]);
});
test("only an upload may be large, and only from somebody who is signed in", async () => {
  const big = await call("POST", "/v1/sessions", null, { email: "eg@example.test", password: "x".repeat(200_000) });
  assert.deepEqual([big.status, big.body.error.code], [413, "TOO_LARGE"]);
  const { port } = new URL(await server.listen({ port: 0, host: "127.0.0.1" }));
  assert.ok(server.server.requestTimeout > 0, "a request that never ends is closed");
  // The head of an upload and not one byte of the file: the answer must not wait for it.
  const status = await new Promise<string>((done, fail) => {
    const s = connect(Number(port), "127.0.0.1", () => s.write("POST /v1/documents HTTP/1.1\r\nhost: x\r\ncontent-type: application/octet-stream\r\ncontent-length: 9000000\r\n\r\n"));
    s.setTimeout(3_000, () => { s.destroy(); fail(new Error("it waited for the file")); }).once("data", (d) => { s.destroy(); done(String(d).split("\r\n")[0]!); }).on("error", fail);
  });
  assert.equal(status, "HTTP/1.1 401 Unauthorized");
});
test("the set-aside counts locked entries, adds up, and carries the disclaimer", async () => {
  const { body } = await call("GET", "/v1/set-aside", "eg");
  assert.equal(body.disclaimer, DISCLAIMER);
  assert.equal(body.receipts, "90225.00");
  assert.equal(body.expenses, "250.00");
  // Profit 89,975: 0 to 40,000 nothing, 15,000 at 10% = 1,500, 15,000 at 15% = 2,250, 19,975 at 20% = 3,995.
  assert.deepEqual([body.setAside, body.level, body.figure, body.scheme, body.pack.id], ["7745.00", "estimate", true, "normal", "EG-2026"]);
  const cents = (s: string) => BigInt(s.replace(".", ""));
  assert.equal(body.buckets.reduce((t: bigint, b: any) => t + cents(b.amount), 0n), cents(body.setAside));
  assert.equal(cents(body.setAside) + cents(body.yours), cents(body.profit));
});
test("a correction adds an entry with the old rate, and only the newest counts", async () => {
  const fix = (amount: string) => call("POST", `/v1/entries/${entryId}/correct`, "eg", { amount });
  const e = await fix("100.00");
  assert.deepEqual([e.status, e.body.home.amount, e.body.rate], [201, "5012.50", "50.125"]);
  assert.equal((await fix("200.00")).body.error.code, "ALREADY_CORRECTED");
  const { entries } = (await call("GET", "/v1/entries", "eg")).body;
  assert.deepEqual(entries.map((x: any) => [x.home.amount, x.replaced, x.readBy]), [["5012.50", false, null], ["90225.00", true, "offline-mock"], ["250.00", false, null]]);
  assert.equal((await call("GET", "/v1/set-aside", "eg")).body.receipts, "5012.50");
  assert.equal((await call("GET", "/v1/entries", "eg2")).body.entries.length, 0);
});
test("the overview agrees with the set-aside and counts what waits", async () => {
  const { body: o } = await call("GET", "/v1/overview", "eg"), { body: s } = await call("GET", "/v1/set-aside", "eg");
  assert.deepEqual(o.setAside, s);
  assert.equal(o.waiting.count, 2);
  assert.deepEqual(o.waiting.lines.map((l: any) => l.line), [1, 2]);
  const usd = o.income.rows.find((r: any) => r.currency === "USD");
  assert.deepEqual([usd.original, usd.home, o.income.months[10], usd.byMonth[10]], ["100.00", "5012.50", "2026-11-01", "5012.50"]);
  assert.deepEqual(o.conversions.map((c: any) => c.home.amount), ["5012.50"]);
});
test("a long ledger comes a page at a time, with nothing lost or repeated", async () => {
  for (let i = 0; i < 120; i++) await call("POST", "/v1/entries", "eg2", { date: `2026-0${1 + (i % 9)}-15`, description: `row ${i}`, direction: "in", amount: `${i + 1}.00`, currency: "EGP" });
  const seen: string[] = [];
  for (let next: string | null = ""; next !== null;) {
    const { body } = await call("GET", `/v1/entries${next ? `?before=${next}` : ""}`, "eg2");
    seen.push(...body.entries.map((e: any) => e.description)); next = body.next;
  }
  assert.deepEqual([seen.length, new Set(seen).size], [120, 120]);
  assert.equal((await call("GET", "/v1/entries?before=nonsense", "eg2")).status, 400);
});
test("the CSV carries the disclaimer, and a description cannot become a formula", async () => {
  await call("POST", "/v1/entries", "gb", { date: "2026-06-01", description: '=HYPERLINK("http://x","pay")', direction: "in", amount: "9.00", currency: "GBP" });
  const r = await server.inject({ url: "/v1/entries.csv", headers: { authorization: `Bearer ${token.gb}` } });
  assert.match(String(r.headers["content-disposition"]), /ledger-gb-2026-12-23\.csv/);
  assert.ok(r.body.startsWith("\uFEFF") && r.body.includes(DISCLAIMER));
  assert.ok(r.body.includes(`"'=HYPERLINK(""http://x"",""pay"")"`));
  assert.ok(!/(^|,)"?[=+@]/m.test(r.body.slice(1)));
});
test("the audit names the person and the reader", async () => {
  const { events, next } = (await call("GET", "/v1/audit", "eg")).body, all = events.toReversed();
  assert.equal(next, null);
  const steps = all.filter((e: any) => /^(fields|entry)/.test(e.action));
  assert.deepEqual(steps.map((e: any) => [e.action, e.by, e.assistedBy]), [
    ["fields.confirmed", "Synthetic Person", "offline-mock"], ["entry.locked", "Synthetic Person", "offline-mock"], ["fields.confirmed", "Synthetic Person", null], ["entry.locked", "Synthetic Person", null],
    ["fields.confirmed", "Synthetic Person", null], ["entry.corrected", "Synthetic Person", null]]);
  assert.equal(steps.at(-1).detail.home[0], "90225.00", "a correction says what was there before");
  assert.deepEqual(steps.at(-1).detail.changed, { amount: ["1800.00", "100.00"] }, "and which fields changed");
  assert.deepEqual(all.filter((e: any) => e.action === "rules.used").map((e: any) => e.detail), [{ was: null, is: "EG-2026 2026.1", year: 2026 }], "the version of the rules is noted once for a tax year");
  assert.equal(all.filter((e: any) => e.action === "rate.kept").length, 1);
  const check = (await call("GET", "/v1/audit/check", "viewer")).body;
  assert.deepEqual([check.intact, check.events, check.last], [true, all.length, events[0].sha256]);
});
test("a correction takes any field, and asks for a rate when the day or the currency changes", async () => {
  // A country of its own year, so the figures other tests check do not move.
  const add = async (fields: object = {}) => (await call("POST", "/v1/entries", "us", { date: "2025-03-01", description: "client", direction: "in", amount: "100.00", currency: "EUR", rate: { rate: "1.10", source: "SAMPLE", asOf: "2025-03-01" }, ...fields })).body.entryId as string;
  const correct = (id: string, body: object) => call("POST", `/v1/entries/${id}/correct`, "us", body);
  const show = async (id: string) => { const { body: e } = await call("GET", `/v1/entries/${id}`, "us"); return [e.date, e.description, e.direction, e.amount.amount, e.amount.currency, e.fx.rate, e.home.amount]; };
  const year = async () => { const { body: b } = await call("GET", "/v1/set-aside?taxYear=2025", "us"); return [b.receipts, b.expenses, b.entries]; };

  let id = await add();
  assert.deepEqual(await year(), ["110.00", "0.00", 1]);
  let r = await correct(id, { direction: "out", description: "software" });
  assert.equal(r.status, 201);
  assert.deepEqual(await show(id = r.body.entryId), ["2025-03-01", "software", "out", "100.00", "EUR", "1.10", "110.00"]);
  assert.deepEqual(await year(), ["0.00", "110.00", 1]);

  for (const change of [{ date: "2025-03-02" }, { currency: "GBP" }]) assert.deepEqual([(await correct(id, change)).body.error.code], ["RATE_NEEDED"], JSON.stringify(change));
  r = await correct(id, { date: "2025-03-02", rate: { rate: "1.20", source: "SAMPLE", asOf: "2025-03-02" } });
  assert.deepEqual(await show(id = r.body.entryId), ["2025-03-02", "software", "out", "100.00", "EUR", "1.20", "120.00"]);

  const other = { rate: "1.25", source: "SAMPLE", asOf: "2025-03-02" };
  assert.equal((await correct(id, { rate: other })).body.error.code, "RATE_REASON", "a second rate for the day still says why");
  r = await correct(id, { rate: { ...other, reason: "the first one was mistyped" } });
  assert.deepEqual(await show(id = r.body.entryId), ["2025-03-02", "software", "out", "100.00", "EUR", "1.25", "125.00"]);

  r = await correct(id, { currency: "USD" });
  assert.deepEqual(await show(id = r.body.entryId), ["2025-03-02", "software", "out", "100.00", "USD", "1", "100.00"]);
  r = await correct(id, { date: "2024-12-31" });
  assert.equal(r.status, 201, "the home currency needs no rate");
  assert.deepEqual(await year(), ["0.00", "0.00", 0], "it moved to another tax year");
  id = r.body.entryId;

  for (const [body, status, code] of [[{}, 400, "BAD_REQUEST"], [{ home: "1.00" }, 400, "BAD_REQUEST"], [{ date: null }, 422, "BAD_DATE"], [{ date: "2027-01-01" }, 422, "FUTURE_DATE"], [{ amount: "0.00" }, 422, "BAD_AMOUNT"], [{ currency: "XXX" }, 422, "BAD_CURRENCY"]] as const) {
    r = await correct(id, body);
    assert.deepEqual([r.status, r.body.error.code], [status, code], JSON.stringify(body));
  }
});
test("a voided entry stays with its reason, stops counting, and is neither corrected nor voided again", async () => {
  const typed = { date: "2025-06-01", description: "typed twice", direction: "in", amount: "70.00", currency: "USD" };
  const add = async (notSameAs?: string[]) => (await call("POST", "/v1/entries", "us", { ...typed, ...(notSameAs && { notSameAs }) })).body.entryId as string;
  const send = (id: string, what: string, body: object, who = "us") => call("POST", `/v1/entries/${id}/${what}`, who, body);
  const receipts = async () => (await call("GET", "/v1/set-aside?taxYear=2025", "us")).body.receipts;
  const kept = await add(), twice = await add([kept]);
  assert.equal(await receipts(), "140.00");
  assert.equal((await send(twice, "void", { reason: "  " })).body.error.code, "REASON_NEEDED");
  assert.equal((await send(twice, "void", {})).status, 400);
  assert.equal((await send(twice, "void", { reason: "not mine" }, "gb")).status, 404);
  const v = await send(twice, "void", { reason: " typed twice " });
  assert.deepEqual([v.status, v.body.voided.reason], [201, "typed twice"]);
  assert.equal(await receipts(), "70.00");
  const shown = (await call("GET", `/v1/entries/${twice}`, "us")).body;
  assert.deepEqual([shown.replaced, shown.voided.reason, shown.voided.by, shown.amount.amount], [true, "typed twice", "Synthetic Person", "70.00"]);
  assert.equal((await call("GET", `/v1/entries/${kept}`, "us")).body.voided, undefined);
  for (const [what, body] of [["void", { reason: "again" }], ["correct", { amount: "1.00" }]] as const) {
    const r = await send(twice, what, body);
    assert.deepEqual([r.status, r.body.error.code], [409, "ALREADY_VOIDED"], what);
  }
  const newest = (await send(kept, "correct", { amount: "80.00" })).body.entryId;
  assert.equal((await send(kept, "void", { reason: "old one" })).body.error.code, "ALREADY_CORRECTED");
  assert.equal(await receipts(), "80.00");
  const csv = (await server.inject({ url: "/v1/entries.csv", headers: { authorization: `Bearer ${token.us}` } })).body;
  assert.match(csv, new RegExp(`,voided,${twice},.*,typed twice\r\n`));
  const event = (await call("GET", "/v1/audit", "us")).body.events.find((e: any) => e.action === "entry.voided");
  assert.deepEqual([event.subjectId, event.by, event.detail], [twice, "Synthetic Person", { home: "70.00" }], "the history holds no free text");

  // A void and a correction of the same entry arriving together: exactly one passes.
  let last = newest;
  for (let i = 0; i < 5; i++) {
    const [a, b] = await Promise.all([send(last, "void", { reason: "race" }), send(last, "correct", { amount: `${90 + i}.00` })]);
    assert.deepEqual([a!.status, b!.status].sort(), [201, 409]);
    last = b!.status === 201 ? b!.body.entryId : await add();
  }
});
test("the daily limit is kept in the database and stops further calls", async () => {
  for (let i = 0; i < 24; i++) await call("POST", `/v1/documents/${(await upload("gb", "a.csv", Buffer.from(`Date,Description,Amount,Currency\n2026-01-0${(i % 9) + 1},limit ${i},5.00,GBP`))).body.documentId}/extract`, "gb");
  const usage = (await call("GET", "/v1/usage", "gb")).body;
  assert.equal(usage.calls, 20);
  assert.equal(usage.microUsd, "0");
  assert.ok(BigInt(usage.simulatedMicroUsd) > 0n);
});
test("deadlines carry a source", async () => {
  const { deadlines } = (await call("GET", "/v1/deadlines", "gb")).body;
  assert.equal(deadlines[0].date, "2027-01-31");
  assert.match(deadlines[0].source.url, /^https:\/\/www\.gov\.uk\//);
});
test("a page that cannot be opened is refused at the door, and one stored earlier says so", async () => {
  const whole = await fixture("d08-statement-gbp.pdf");
  const r = await upload("gb", "broken.pdf", whole.subarray(0, 300));
  assert.deepEqual([r.status, r.body.error.code], [422, "UNREADABLE"]);
  const id = (await upload("gb", "kept.pdf", Buffer.concat([whole, Buffer.from("\n%")]))).body.documentId;
  const { rows: [d] } = await db.owner.query("SELECT region_id, storage_key FROM documents WHERE document_id = $1", [id]);
  await writeFile(join(storage, RESIDENCY[d.region_id as "eu-central"].bucket, d.storage_key), whole.subarray(0, 300));
  assert.equal((await call("GET", `/v1/documents/${id}`, "gb")).status, 200);
  for (const [method, path] of [["GET", "page"], ["POST", "extract"]] as const) assert.equal((await call(method, `/v1/documents/${id}/${path}`, "gb")).body.error.code, "UNREADABLE", path);
});
test("text the database cannot hold and amounts beyond it are refused with a reason", async () => {
  const entry = { date: "2026-10-01", description: "a\u0000b", direction: "in", amount: "1.00", currency: "GBP" };
  assert.equal((await call("POST", "/v1/entries", "gb", entry)).body.error.code, "BAD_REQUEST");
  const huge = { ...entry, description: "x", amount: "999999999999999.00", currency: "USD", rate: { rate: "999999999", source: "SAMPLE", asOf: "2026-10-01" } };
  for (const url of ["/v1/preview", "/v1/entries"]) assert.deepEqual([(await call("POST", url, "gb", huge)).status, (await call("POST", url, "gb", huge)).body.error.code], [422, "BAD_AMOUNT"], url);
  const csv = Buffer.from(`Date,Description,Amount,Currency\n${"2026-10-01,Long enough to pass the first look,5.00,GBP\n".repeat(12)}2026-10-02,Nul\u0000here,6.00,GBP\n`);
  const id = (await upload("gb", "nul.csv", csv)).body.documentId;
  assert.equal((await call("POST", `/v1/documents/${id}/extract`, "gb")).status, 201);
});
test("deleting an account clears the person, ends the session and keeps the ledger", async () => {
  assert.equal((await call("POST", "/v1/me/close", "eg", { password: "wrong" })).status, 401);
  assert.equal((await call("POST", "/v1/me/close", "eg", { password: PASSWORD })).status, 204);
  assert.equal((await call("GET", "/v1/entries", "eg")).status, 401);
  assert.equal((await call("GET", "/v1/entries", "viewer")).status, 401, "the people they let in leave with them");
  assert.equal((await db.owner.query("SELECT 1 FROM ledger_entries e JOIN users u ON u.user_id = e.locked_by WHERE u.anonymized_at IS NOT NULL")).rowCount, 3);
});
test("a formula after a semicolon or a tab in a cell is text too", () => {
  for (const [value, cell] of [["x;=1+1;y", "x;'=1+1;y"], ["x\t@a", "x\t'@a"], ["=1;+2", "'=1;'+2"], ["\n=1", "\"'\n=1\""], ["-5.00", "'-5.00"], ["a = b; c-d", "a = b; c-d"]] as const) assert.equal(csvCell(value), cell);
});
test("a photo is kept without the place it was taken, and is still known when it comes again", async () => {
  const place = "30.0444N 31.2357E", exif = Buffer.from(`Exif\0\0MM\0*\0\0\0\x08\0\0${place}`, "latin1");
  const photo = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, exif.length + 2]), exif, Buffer.from([0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9])]);
  const made = await upload("gb", "home.jpg", photo);
  assert.equal(made.status, 201);
  const kept = (await server.inject({ url: `/v1/documents/${made.body.documentId}/page`, headers: { authorization: `Bearer ${token.gb}` } })).rawPayload;
  assert.ok(!kept.includes(place));
  assert.equal((await upload("gb", "home.jpg", photo)).body.error.code, "DUPLICATE");
});
