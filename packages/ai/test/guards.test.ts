import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { ExtractionGateway, type Extraction, MemoryQuotaStore, type Provider, ProviderError, type ProviderRequest, type TenantScope, cleanText, hidePeople, holdMicroUsd } from "../src/index.ts";

const scope: TenantScope = { tenantId: "t", regionId: "us-east", countryCode: "US" };
const price = { input: 2_000_000n, output: 10_000_000n };
const answer = (line: object = {}, rest: object = {}) => JSON.stringify({ kind: "statement", issuer: null, questions: [], lines: [{ date: "2026-12-01", description: "x", direction: "in", amount: "42.60", currency: "USD", sourceLine: 0, ...line }], ...rest });
const provider = (complete: Provider["complete"]): Provider => ({ name: "double", model: "none", mode: "live", price, complete });
/** A limit with room for this many held calls, and a little less than one more. */
async function roomFor(calls: bigint, text: string): Promise<bigint> {
  let held = 0n;
  const quota = new MemoryQuotaStore(), first = quota.reserve.bind(quota);
  quota.reserve = (s, l, microUsd, simulated) => { held = microUsd; return first(s, l, microUsd, simulated); };
  await new ExtractionGateway({ providers: [provider(async () => ({ text: answer(), inputTokens: 1, outputTokens: 1 }))], quota }).extract(scope, text);
  return held * (calls + 1n) - 1n;
}

test("parallel reads cannot pass the daily cost limit, and the real cost replaces the held one", async () => {
  const quota = new MemoryQuotaStore();
  let calls = 0, release = () => {};
  const open = new Promise<void>((r) => { release = r; });
  const p = provider(async () => { calls++; await open; return { text: answer(), inputTokens: 100, outputTokens: 10 }; });
  const g = new ExtractionGateway({ providers: [p], quota, limits: { callsPerDay: 100, microUsdPerDay: await roomFor(3n, "TOTAL USD 42.60 page 0") } });
  const all = Array.from({ length: 9 }, (_, i) => g.extract(scope, `TOTAL USD 42.60 page ${i}`));
  await new Promise((r) => setTimeout(r, 50));
  release();
  const done = await Promise.all(all);
  assert.equal(calls, 3);
  assert.deepEqual(done.filter((r) => r.reason === "the daily limit is reached").length, 6);
  assert.deepEqual(await quota.read(scope), { calls: 3, microUsd: 900n, simulatedMicroUsd: 0n });
  assert.equal((await g.extract(scope, "TOTAL USD 42.60 page 9")).status, "proposed", "what was held and not spent is free again");
});
test("a failed call gives back what it held, unless it was billed or may have been", async () => {
  const spentBy = async (complete: Provider["complete"], timeoutMs = 5000) => {
    const quota = new MemoryQuotaStore();
    let held = 0n;
    const p = provider((r, signal) => { held = holdMicroUsd(price, r); return complete(r, signal); });
    const r = await new ExtractionGateway({ providers: [p], quota, timeoutMs }).extract(scope, "TOTAL USD 42.60");
    const { microUsd } = await quota.read(scope);
    assert.equal(r.costMicroUsd, microUsd, "the result and the day agree");
    return { microUsd, held };
  };
  const fails = (error: Error) => async () => { throw error; };
  assert.equal((await spentBy(fails(new ProviderError("transient", "status 529")))).microUsd, 0n);
  assert.equal((await spentBy(fails(new TypeError("no network")))).microUsd, 0n);
  assert.equal((await spentBy(fails(new ProviderError("truncated", "cut off", { inputTokens: 1000, outputTokens: 100 })))).microUsd, 3000n);
  const uncounted = await spentBy(fails(new ProviderError("transient", "no token counts", "unknown")));
  assert.ok(uncounted.held > 0n && uncounted.microUsd === uncounted.held);
  const late = await spentBy((_, signal) => new Promise((_, no) => { const wait = setTimeout(() => {}, 5000); signal.addEventListener("abort", () => { clearTimeout(wait); no(signal.reason); }); }), 20);
  assert.ok(late.held > 0n && late.microUsd === late.held);
});
test("a call that ends after midnight is settled on the day it began", async () => {
  let day = "2026-12-01";
  const quota = new MemoryQuotaStore(() => day), limits = { callsPerDay: 5, microUsdPerDay: 1000n };
  const hold = (await quota.reserve(scope, limits, 800n, false))!;
  assert.equal(await quota.reserve(scope, limits, 201n, false), null);
  day = "2026-12-02";
  await quota.settle(scope, hold, 50n);
  assert.equal((await quota.read(scope)).microUsd, 0n);
  day = "2026-12-01";
  assert.deepEqual(await quota.read(scope), { calls: 1, microUsd: 50n, simulatedMicroUsd: 0n });
});

const PAGE = `Bank of Lower Quandry
Account holder: Pim Wobblethorpe
Account number: 12345678  Sort code 12-34-56
IBAN GB29 NWBK 6016 1331 9268 19
2026-12-01 Transfer from Juniper Fakenham 1,250.00 USD
2026-12-02 Card ****4321 Oxbow Lane Ltd 42.60 USD
2026-12-03 WOBBLETHORPE P refund 5.00 USD`;
const SECRETS = ["Pim", "obblethorpe", "OBBLETHORPE", "12345678", "12-34-56", "NWBK", "9268", "Juniper", "Fakenham", "4321"];

test("the model never sees a name or an account number, and the person gets them back", async () => {
  const seen: ProviderRequest[] = [];
  const reply = (r: ProviderRequest) => {
    const at = r.documentText.split("\n"), words = at[4]!.slice(11, at[4]!.indexOf(" 1,250"));
    return answer({ description: words, amount: "1250.00", sourceLine: 4 }, { issuer: at[0], questions: [`Is ${/\[NAME A\]/.exec(r.documentText)![0].toLowerCase()} you?`] });
  };
  const g = new ExtractionGateway({ providers: [provider(async (r) => { seen.push(r); return { text: r.repair ? reply(r) : reply(r).replace('"1250.00"', '"1,250.00"'), inputTokens: 1, outputTokens: 1 }; })] });
  const r = await g.extract(scope, PAGE);
  assert.equal(seen.length, 2, "the repair was sent too");
  const sent = JSON.stringify([seen, r.trace], (_, v) => (typeof v === "bigint" ? String(v) : v));
  for (const s of SECRETS) assert.ok(!sent.includes(s), s);
  assert.ok(sent.includes("Oxbow Lane Ltd") && sent.includes("Bank of Lower Quandry"), "a business is not hidden");
  const e = r.extraction as Extraction;
  assert.equal(e.lines[0]!.description, "Transfer from Juniper Fakenham");
  assert.equal(e.lines[0]!.amount, "1250.00");
  assert.match(e.questions[0]!, /^Is (Pim Wobblethorpe|Juniper Fakenham) you\?$/);
  assert.deepEqual([r.trace[0]!.detail!.numbersHidden, r.trace[0]!.stage], [4, "input"]);
});
test("names are found by label, title, column, party and what the workspace knows, in English and Arabic", () => {
  const hides = (page: string, secret: string, known: string[] = []) => {
    const h = hidePeople(page, known);
    assert.ok(!h.text.includes(secret), `${secret} in: ${h.text}`);
    assert.equal(h.restore(h.text), page);
  };
  for (const [page, secret] of [
    ["Account holder,Pim Wobblethorpe", "Pim"], ["Account holder   Pim Wobblethorpe", "Pim"], ["Cardholder Pim Wobblethorpe", "Pim"],
    ['"Profile";"Tansy Mockridge, London"', "Tansy"], ["Member: Juniper Fakenham\tMain account", "Juniper"], ["Payment to Mr. P. Wobblethorpe 20.00", "Wobblethorpe"],
    ["PAID BY JUNIPER FAKENHAM USD 700", "FAKENHAM"], ["Transfer to Ana de la Cruz", "Cruz"], ["2026-01-02,Invoice 7 from Juniper Fakenham,Received,12.00", "Juniper"],
    ["Date,Payee,Amount\n2026-01-02,Juniper Fakenham,12.00\n2026-01-03,Pim,4.00", "Pim"],
    ["اسم العميل;زعفران أبو قنديل", "زعفران"], ["صاحب الحساب: زعفران قنديل", "قنديل"], ["حوالة واردة من زعفران قنديل ٥٠٠٫٠٠ دولار", "زعفران"], ["دفعة إلى السيد زعفران قنديل", "زعفران"],
    ["Account number,12345678", "12345678"], ["Account 12345678 GBP", "12345678"], ["رقم الحساب: ١٢٣٤٥٦٧٨", "١٢٣٤"], ["Card ending in 4321", "4321"], ["VISA xxxx-xxxx-xxxx-4321", "4321"],
    ["4000 1234 5678 9010", "5678"], ["ref 1234567890,12.00", "1234567890"], ["SA03 8000 0000 6080 1016 7519 1250.00", "7519"],
  ] as const) hides(page, secret);
  hides("card purchase, wobblethorpe", "wobblethorpe", ["Pim Wobblethorpe"]);
  hides("Shop run by Shady", "Shady", ["Shady"]);
  // A tag that the page prints itself is not mistaken for one of ours.
  const odd = hidePeople("[NAME A]\nAccount holder: Pim Wobblethorpe");
  assert.equal(odd.restore("[NAME A] and [NAME B]"), "[NAME A] and Pim Wobblethorpe");
});
test("an amount, a date, a currency and a business are never hidden", () => {
  for (const page of [
    "2026-11-02 Card 4800 JPY", "CARD,4800,JPY", "CARD 2026-11-02 45.99", "CARD 02-11-2026 45.99", "Account 1250.00", "TOTAL 1,250,000.00", "185000,JPY", "123456789.00", "Posted 20261102091422 5.00",
    "Payee,Amount,Currency", "Name;Amount;Date", "Statement for November 2026", "Payment from USD Account", "Received from Oxbow Lane Ltd", "تحويل من شركة سرابيل الرقمية", "تحويل من حساب دولار", "**** 4800 JPY", "Customer: USD",
  ]) assert.equal(hidePeople(page).text, page);
  for (const set of ["fixtures", "holdout"]) {
    const dir = new URL(`../../../evals/${set}/`, import.meta.url);
    for (const f of readdirSync(dir).filter((x) => x.endsWith(".csv"))) {
      const page = cleanText(readFileSync(new URL(f, dir), "utf8")), h = hidePeople(page);
      assert.equal(h.restore(h.text), page, f);
      assert.equal(h.text.split("\n").length, page.split("\n").length, f);
      const figures = (t: string) => t.match(/[\d٠-٩][\d٠-٩.,٫٬/:-]*/g);
      assert.deepEqual(figures(h.text), figures(page), f);
    }
  }
});
