import assert from "node:assert/strict";
import { test } from "node:test";
import { ExtractionGateway, MAX_NAMES, type Provider, type TenantScope, TooManyNames, hidePeople } from "../src/index.ts";

const scope: TenantScope = { tenantId: "t", regionId: "us-east", countryCode: "US" };
/** A made-up name for each number, letters only, so that every row holds a different one. */
const nameOf = (n: number) => { let s = ""; for (let i = 0; i < 5; i++) { s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26); } return `Pim Q${s}`; };
const csv = (rows: number, name = nameOf) => ["Date,Name,Amount,Currency", ...Array.from({ length: rows }, (_, i) => `2026-12-01,${name(i)},5.00,USD`)].join("\n");
const refusal = async (text: string) => {
  let calls = 0;
  const provider: Provider = { name: "double", model: "none", mode: "live", price: { input: 1n, output: 1n }, complete: async () => { calls++; return { text: "{}", inputTokens: 1, outputTokens: 1 }; } };
  const started = performance.now();
  const r = await new ExtractionGateway({ providers: [provider] }).extract(scope, text);
  const ms = performance.now() - started;
  assert.deepEqual([r.status, r.reason, r.extraction, r.flags, calls, r.attempts], ["abstained", "the document is too long for one read", null, [], 0, 0]);
  assert.deepEqual(r.trace.map((s) => s.stage), ["input", "injection", "result"]);
  return ms;
};

test("a text that is too long is refused before anything searches it", async () => {
  const text = csv(9_000);
  assert.ok(text.length > 250_000);
  const ms = await refusal(text);
  assert.ok(ms < 250, `took ${Math.round(ms)} ms`);
});
test("a text that grows past the limit when it is cleaned is refused too", async () => { await refusal(`Name,Amount\n${"\uFDFA".repeat(20_000)}`); });
test("a page with more names than can be hidden is not sent", async () => {
  const text = csv(1_500);
  assert.ok(text.length < 60_000);
  await refusal(text);
  assert.throws(() => hidePeople(text), TooManyNames);
});
test("the same few names on many rows are still hidden", () => {
  const hidden = hidePeople(csv(1_500, (i) => nameOf(i % 100)));
  assert.equal(hidden.names, 100);
  assert.doesNotMatch(hidden.text, /Pim/);
  assert.ok(MAX_NAMES >= 200);
});
