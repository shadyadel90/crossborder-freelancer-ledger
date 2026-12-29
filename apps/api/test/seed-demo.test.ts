import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import { SAMPLES, SAMPLE_PASSWORD, TEAM, seedDemo } from "../src/seed-demo.ts";
import { buildServer } from "../src/server.ts";

let db: Awaited<ReturnType<typeof createTestDatabase>>, server: ReturnType<typeof buildServer>, storage: string, made: Awaited<ReturnType<typeof seedDemo>>;
before(async () => {
  db = await createTestDatabase("sample"); storage = await mkdtemp(join(tmpdir(), "ledger-sample-"));
  made = await seedDemo(db, storage);
  server = buildServer({ app: db.app, extractor: db.extractor, admin: db.admin, providers: [new MockProvider()], storageDir: storage });
});
after(async () => { await server.close(); await db.close(); await rm(storage, { recursive: true, force: true }); });

test("the sample people can sign in, and each country has something to do", async () => {
  assert.ok(made.entries > 30 && made.waiting > 8, JSON.stringify(made));
  for (const [country, s] of Object.entries(SAMPLES)) for (const [name, email] of [s.owner, s.accountant]) {
    const { token } = (await server.inject({ method: "POST", url: "/v1/sessions", payload: { email, password: SAMPLE_PASSWORD, device: "phone" } })).json();
    const get = async (url: string) => (await server.inject({ url, headers: { authorization: `Bearer ${token}` } })).json();
    const me = await get("/v1/me"), o = await get("/v1/overview");
    assert.deepEqual([me.name, me.country], [name, country]);
    assert.ok(o.waiting.count > 0 && o.questions === 1 && o.deadlines.length > 0 && o.income.rows.length > 1, country);
    assert.equal((await get("/v1/audit/check")).intact, true);
  }
});
test("the accountants on the list are marked as samples, one question waits and one was offered", async () => {
  const help = async (email: string) => {
    const { token } = (await server.inject({ method: "POST", url: "/v1/sessions", payload: { email, password: SAMPLE_PASSWORD, device: "phone" } })).json();
    return (await server.inject({ url: "/v1/help", headers: { authorization: `Bearer ${token}` } })).json();
  };
  const eg = await help(SAMPLES.EG.owner[1]), gb = await help(SAMPLES.GB.owner[1]), us = await help(SAMPLES.US.owner[1]);
  assert.deepEqual([eg.request.state, eg.request.accountant, eg.listed, us.request], ["open", null, false, null]);
  assert.deepEqual([gb.request.state, gb.request.accountant.name, gb.request.accountant.licence, gb.request.accountant.sample, gb.listed], ["offered", "Sample accountant", "SAMPLE-0002", true, false]);
});
test("the sample team signs in without choosing a password first", async () => {
  for (const [, email] of TEAM) {
    const r = await server.inject({ method: "POST", url: "/admin/v1/sessions", headers: { "x-ledger-client": "web" }, payload: { email, password: SAMPLE_PASSWORD } });
    assert.equal(r.statusCode, 201, email);
    assert.equal((await server.inject({ url: "/admin/v1/numbers", headers: { cookie: String(r.headers["set-cookie"]).split(";")[0]! } })).statusCode, 200);
  }
});
