/** How long the slow routes take on a big synthetic workspace: npm run bench. Real server and database, one request at a time. */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import { seedAccount } from "../src/seed.ts";
import { buildServer } from "../src/server.ts";
import { fill } from "./fill.ts";

const SIZE = { pages: 2_000, lines: 10, entries: 15_000 }, OTHERS = 40, ROUNDS = 15;
const db = await createTestDatabase("bench"), storageDir = await mkdtemp(join(tmpdir(), "ledger-bench-"));
const server = buildServer({ app: db.app, extractor: db.extractor, providers: [new MockProvider()], storageDir });
try {
  for (let i = 0; i < OTHERS; i++) { const o = await seedAccount(db, "EG", `other-${i}@example.test`, "synthetic pass phrase"); await fill(db, o.scope, o.userId, { pages: 100, lines: 10, entries: 700 }); }
  const me = await seedAccount(db, "EG", "big@example.test", "synthetic pass phrase");
  await fill(db, me.scope, me.userId, SIZE);
  await db.owner.query("ANALYZE");
  const { token } = (await server.inject({ method: "POST", url: "/v1/sessions", payload: { email: me.email, password: "synthetic pass phrase" } })).json();
  const get = (url: string) => server.inject({ method: "GET", url, headers: { authorization: `Bearer ${token}` } });
  const deep = await (async () => { let next = ""; for (let i = 0; i < 100; i++) next = (await get(`/v1/entries${next ? `?before=${next}` : ""}`)).json().next; return next; })();
  const document = (await get("/v1/documents")).json().documents[0].documentId;
  console.log(`One workspace with ${SIZE.pages} pages, ${SIZE.pages * SIZE.lines} lines read and ${SIZE.entries} entries, next to ${OTHERS} smaller ones. Median and slowest of ${ROUNDS}, in ms.`);
  for (const [name, url] of [["Overview", "/v1/overview"], ["Set-aside", "/v1/set-aside"], ["Ledger, first page", "/v1/entries"], ["Ledger, page 101", `/v1/entries?before=${deep}`], ["Pages, first 50", "/v1/documents"], ["One page", `/v1/documents/${document}`], ["CSV of everything", "/v1/entries.csv"], ["History, first page", "/v1/audit"]] as const) {
    const times: number[] = [];
    for (let i = 0; i < ROUNDS; i++) { const t = performance.now(), r = await get(url); times.push(performance.now() - t); if (r.statusCode !== 200) throw new Error(`${name}: ${r.statusCode} ${r.body.slice(0, 200)}`); }
    times.sort((a, b) => a - b);
    console.log(`| ${name} | ${times[ROUNDS >> 1]!.toFixed(1)} | ${times.at(-1)!.toFixed(1)} |`);
  }
} finally { await server.close(); await db.close(); await rm(storageDir, { recursive: true, force: true }); }
