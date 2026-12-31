import assert from "node:assert/strict";
import { test } from "node:test";
import { createContext, runInContext } from "node:vm";
import type { CountryCode } from "@ledger/domain";
import { pages, sample as bundle } from "./build.ts";
import { SampleServer } from "./sample.ts";

const all = await pages();
async function open(country: CountryCode, token = "owner") {
  const s = new SampleServer(country, all);
  const call = async (method: string, path: string, body?: unknown, as = token) => { const a = await s.handle(method, `/v1/${path}`, as, body); return { status: a.status, body: JSON.parse(JSON.stringify(a.body)) as any }; };
  return call;
}
const five = ({ date, description, direction, amount, currency }: Record<string, unknown>) => ({ date, description, direction, amount, currency });
async function read(call: Awaited<ReturnType<typeof open>>) { const { documentId } = (await call("POST", "documents")).body; await call("POST", `documents/${documentId}/extract`); return (await call("GET", `documents/${documentId}`)).body.reading; }

test("reading a page saves nothing: no entry, and no figure moves", async () => {
  for (const country of ["EG", "GB", "US"] as const) {
    const call = await open(country), before = [(await call("GET", "entries")).body, (await call("GET", "set-aside")).body], r = await read(call);
    assert.ok(r.lines.length > 0, country); assert.ok(r.lines.every((l: { entryId: unknown }) => l.entryId === null));
    assert.deepEqual([(await call("GET", "entries")).body, (await call("GET", "set-aside")).body], before, country);
    assert.equal((await call("GET", "overview")).body.waiting.count, r.lines.length);
  }
});
test("a preview saves nothing, and a line is saved once and as the person sent it", async () => {
  const call = await open("EG"), r = await read(call), i = r.lines.findIndex((l: Record<string, unknown>) => Object.values(five(l)).every((v) => v !== null)), sent = { ...five(r.lines[i]), description: "Put right by a person", amount: "1111.00" };
  const n = (await call("GET", "entries")).body.entries.length, seen = (await call("POST", "preview", sent)).body; assert.equal((await call("GET", "entries")).body.entries.length, n);
  const url = `extractions/${r.extractionId}/lines/${i}/lock`, done = await call("POST", url, sent); assert.equal(done.status, 201); assert.deepEqual(done.body.home, seen.home); assert.equal(done.body.amount.amount, "1111.00");
  assert.equal((await call("GET", "set-aside")).body.setAside, seen.setAside.amount);
  assert.equal((await call("POST", url, sent)).body.error.code, "ALREADY_DONE"); assert.equal((await call("GET", "entries")).body.entries.length, n + 1);
});
test("a line with a gap is refused until a person fills it, and a repeated entry is refused", async () => {
  const call = await open("GB"), blank = { date: "2026-12-10", description: "Typed", direction: "in", amount: null, currency: "GBP", key: "k" };
  assert.equal((await call("POST", "entries", blank)).body.error.code, "BAD_AMOUNT"); assert.equal((await call("POST", "entries", { ...blank, amount: "5.00" })).status, 201); assert.equal((await call("POST", "entries", { ...blank, amount: "5.00" })).body.error.code, "ALREADY_DONE");
  assert.equal((await call("POST", "entries", { ...blank, amount: "5.00", currency: "USD", key: "k2", rate: { rate: "0.8", source: "Bank", asOf: "2026-12-10" } })).body.home.amount, "4.00");
});
test("any field of an entry is put right, and one that should not be there is removed and stays in the list", async () => {
  const call = await open("GB"), list = async () => (await call("GET", "entries")).body.entries as any[], old = (await list()).find((e) => !e.replaced && e.amount.currency === "GBP" && e.direction === "in"), was = (await call("GET", "set-aside")).body;
  const { entryId } = (await call("POST", `entries/${old.entryId}/correct`, { description: "Another name", date: "2026-12-01" })).body, made = (await list()).find((e) => e.entryId === entryId);
  assert.deepEqual([made.description, made.date, made.amount, made.correctsEntryId], ["Another name", "2026-12-01", old.amount, old.entryId]); assert.equal((await call("GET", "set-aside")).body.receipts, was.receipts);
  assert.equal((await call("POST", `entries/${entryId}/correct`, {})).body.error.code, "BAD_REQUEST"); assert.equal((await call("POST", `entries/${entryId}/void`, { reason: " " })).body.error.code, "REASON_NEEDED"); assert.equal((await call("POST", `entries/${old.entryId}/void`, { reason: "x" })).body.error.code, "ALREADY_CORRECTED");
  assert.equal((await call("POST", `entries/${entryId}/void`, { reason: "Typed twice" })).status, 201); const gone = (await list()).find((e) => e.entryId === entryId); assert.equal(gone.replaced, true); assert.equal(gone.voided.reason, "Typed twice");
  const now = (await call("GET", "set-aside")).body; assert.equal(now.entries, was.entries - 1); assert.notEqual(now.receipts, was.receipts);
  for (const path of ["void", "correct"]) assert.equal((await call("POST", `entries/${entryId}/${path}`, { reason: "x", description: "x" })).body.error.code, "ALREADY_VOIDED");
});
test("the accountant reads and checks, and changes nothing", async () => {
  const call = await open("US", "viewer"), id = (await call("GET", "entries")).body.entries[0].entryId;
  for (const [path, body] of [["documents"], ["preview", {}], ["entries", {}], [`entries/${id}/correct`, { amount: "1.00" }], [`entries/${id}/void`, { reason: "x" }]] as const) assert.equal((await call("POST", path, body)).body.error.code, "READ_ONLY");
  assert.equal((await call("POST", `entries/${id}/checks`, { state: "question", note: " " })).body.error.code, "NOTE_NEEDED"); assert.equal((await call("POST", `entries/${id}/checks`, { state: "checked", note: null })).status, 201);
  assert.equal((await call("POST", `entries/${id}/checks`, { state: "checked", note: null }, "owner")).body.error.code, "SECOND_PERSON");
});

test("the sample has the rules and the choice of the server", async () => {
  const call = await open("GB"), before = (await call("GET", "set-aside")).body, rules = (await call("GET", "rules")).body, dates = (await call("GET", "deadlines")).body;
  assert.ok(rules.sources.length > 0 && rules.sources.every((s: { url: string }) => s.url.startsWith("https://"))); assert.equal(dates.level, "official"); assert.deepEqual(dates.taxYearStart, { month: 4, day: 6 });
  const own = await call("POST", "tax-choice", { taxYear: before.taxYear, percent: "22.5" }); assert.equal(own.status, 201); assert.equal(own.body.own, 2250); assert.notEqual(own.body.setAside, before.setAside);
  assert.equal((await call("POST", "tax-choice", { taxYear: before.taxYear, percent: "101" })).body.error.code, "BAD_PERCENT"); assert.equal((await call("POST", "tax-choice", { taxYear: before.taxYear, scheme: "none" })).body.error.code, "UNKNOWN_SCHEME");
  assert.deepEqual((await call("POST", "tax-choice", { taxYear: before.taxYear })).body, before); assert.equal((await call("POST", "tax-choice", { taxYear: before.taxYear }, "viewer")).body.error.code, "READ_ONLY");
});
test("the sample has suggestions, an accountant who says that nobody is real, and reminders", async () => {
  const call = await open("GB"), look = await open("GB", "viewer"), all = (await call("GET", "suggestions")).body, first = all.suggestions[0];
  assert.ok(all.suggestions.length > 0 && all.suggestions.every((s: { away: boolean; source: { url: string } }) => !s.away && s.source.url.startsWith("https://")));
  assert.equal((await call("POST", `suggestions/${first.id}/away?taxYear=${all.taxYear}`)).status, 204); assert.equal((await call("GET", "suggestions")).body.suggestions[0].away, true); assert.equal((await call("POST", "suggestions/nothing/away")).status, 404);
  assert.deepEqual((await call("GET", "help")).body, { listed: false, request: null }); assert.equal((await call("POST", "help", { question: "x", language: "en" }, "viewer")).body.error.code, "READ_ONLY"); assert.equal((await look("GET", "help")).status, 200);
  const asked = (await call("POST", "help", { question: " Do I register? ", language: "en" })).body.request; assert.equal(asked.state, "open"); assert.equal(asked.question, "Do I register?"); assert.equal((await call("POST", "help", { question: "x", language: "en" })).body.error.code, "ONE_REQUEST");
  const { request } = (await call("GET", "help")).body, { accountant } = request; assert.equal(request.state, "offered"); assert.equal(accountant.sample, true);
  assert.equal((await call("POST", `help/${request.id}/accept`, { accountantId: "other" })).body.error.code, "HELP_STEP"); assert.ok((await call("POST", `help/${request.id}/accept`, { accountantId: accountant.id })).body.code); assert.equal((await call("GET", "help")).body.request.state, "accepted");
  assert.equal((await call("POST", `help/${request.id}/close`)).status, 204); assert.equal((await call("GET", "help")).body.request, null);
  const again = (await call("POST", "help", { question: "Again", language: "en" })).body.request; await call("GET", "help"); assert.equal((await call("POST", `help/${again.id}/decline`, { accountantId: accountant.id })).status, 204); assert.equal((await call("GET", "help")).body.request.state, "open");
  assert.equal((await call("GET", "reminders")).body.daysAhead, null); assert.deepEqual((await call("PUT", "reminders", { daysAhead: 7, web: false })).body, { daysAhead: 7, web: false, calendar: null }); assert.equal((await call("GET", "reminders", undefined, "viewer")).body.daysAhead, null);
  assert.equal((await call("GET", "rules")).body.signed.sample, true);
});
test("the sample starts in a web view of 2023, which has no Node and not every newer part of the language", async () => {
  const answers: string[] = [], old = class extends URL {};
  Object.defineProperty(old, "canParse", { value: undefined });
  const view = createContext({ URL: old, TextEncoder, crypto: globalThis.crypto, Bridge: { answer: (_: string, json: string) => answers.push(json) } });
  // As it was before Chrome 114.
  runInContext("delete Object.groupBy; delete Map.groupBy; delete Promise.withResolvers; delete Array.fromAsync; delete Set.prototype.union; delete Iterator.prototype.map;", view);
  runInContext(await bundle(), view);
  runInContext('sample("1", "GB", "GET", "/v1/overview", "owner", null)', view);
  for (let i = 0; i < 100 && !answers.length; i++) await new Promise((r) => setTimeout(r, 20));
  assert.equal(JSON.parse(answers[0]!).status, 200);
});
