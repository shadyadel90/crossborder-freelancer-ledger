/** Saves what the real server answers about the sample people, for the tests of the iPhone app: npm run phone:answers */
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import { SAMPLES, SAMPLE_PASSWORD, seedDemo } from "../../apps/api/src/seed-demo.ts";
import { buildServer } from "../../apps/api/src/server.ts";

export const answersFile = (country: string) => new URL(`Ledger/Tests/LedgerCoreTests/Fixtures/sample-${country}.json`, import.meta.url);
const NOW = () => new Date("2026-12-23T12:00:00Z");

/** One object for each country, with every answer the app reads. The names are the ones ContractTests.swift expects. */
export async function collectAnswers(): Promise<Record<string, Record<string, unknown>>> {
  const db = await createTestDatabase("answers"), storageDir = await mkdtemp(join(tmpdir(), "ledger-answers-"));
  const server = buildServer({ app: db.app, extractor: db.extractor, providers: [new MockProvider()], storageDir, now: NOW });
  try {
    await seedDemo(db, storageDir, () => {}, NOW);
    // Invented rates, so that there is one to offer.
    await db.keeper.query("SELECT app.rates_add('ecb', $1::jsonb)", [JSON.stringify([["USD", "1.25"], ["GBP", "0.8"], ["EGP", "62.5"]].map(([quote, rate]) => ({ quote, day: "2026-12-08", rate })))]);
    const all: Record<string, Record<string, unknown>> = {};
    for (const [country, s] of Object.entries(SAMPLES)) {
      const signIn = async (email: string) => (await server.inject({ method: "POST", url: "/v1/sessions", payload: { email, password: SAMPLE_PASSWORD, device: "phone" } })).json().token as string;
      const token = await signIn(s.owner[1]), viewer = await signIn(s.accountant[1]);
      const get = async (url: string, as = token) => (await server.inject({ url, headers: { authorization: `Bearer ${as}` } })).json();
      const post = async (url: string, payload?: object, as = token) => { const r = await server.inject({ method: "POST", url, ...(payload ? { payload } : {}), headers: { authorization: `Bearer ${as}` } }); return r.body ? r.json() : null; };
      const typed = { date: "2026-12-10", description: "Sample entry", direction: "in", amount: "100.00", currency: country === "GB" ? "USD" : "GBP" };
      const rate = { rate: "1.5", source: "SAMPLE", asOf: "2026-12-10" }, key = randomUUID();
      const { sources, open, version, signed } = await get("/v1/rules"); // the rest of a rule file is not read by a phone
      const answers: Record<string, unknown> = { countries: (await get("/v1/countries")).countries.filter((c: { code: string }) => c.code in SAMPLES), rules: { sources, open, version, signed }, me: await get("/v1/me"), accountant: await get("/v1/me", viewer), overview: await get("/v1/overview"), setAside: await get("/v1/set-aside"), deadlines: await get("/v1/deadlines"), documents: await get("/v1/documents"), suggestions: await get("/v1/suggestions"), help: await get("/v1/help"), reminders: await get("/v1/reminders") };
      const { request } = answers.help as { request: { id: string; accountant: { id: string } | null } | null };
      if (!request) answers.asked = await post("/v1/help", { question: "Sample question", language: "en" });
      if (request?.accountant) { answers.letIn = await post(`/v1/help/${request.id}/accept`, { accountantId: request.accountant.id }); answers.accepted = await get("/v1/help"); }
      answers.reminded = (await server.inject({ method: "PUT", url: "/v1/reminders", payload: { daysAhead: 7, web: false }, headers: { authorization: `Bearer ${token}` } })).json();
      answers.pages = await Promise.all((answers.documents as { documents: { documentId: string }[] }).documents.map((d) => get(`/v1/documents/${d.documentId}`)));
      const offer = (from: string, day: string) => get(`/v1/rates?from=${from}&to=${(answers.me as { homeCurrency: string }).homeCurrency}&day=${day}`);
      answers.rate = await offer(typed.currency, typed.date); answers.noOffer = await offer(typed.currency, "2026-06-10");
      answers.preview = await post("/v1/preview", { ...typed, rate });
      answers.locked = await post("/v1/entries", { ...typed, rate, key });
      const other = { ...typed, rate: { ...rate, rate: "1.6" }, notSameAs: [(answers.locked as { entryId: string }).entryId] }; // the same day and amount, so the server asks
      answers.refusals = {
        noDate: await post("/v1/preview", { ...typed, date: null }), noRate: await post("/v1/preview", typed), twice: await post("/v1/entries", { ...typed, rate, key }),
        otherRate: await post("/v1/entries", other), notTheOwner: await post("/v1/entries", { ...typed, rate }, viewer), ownCheck: await post(`/v1/entries/${(answers.locked as { entryId: string }).entryId}/checks`, { state: "checked", note: null }),
        wrongInvitation: await post("/v1/invitations/accept", { code: "AAAAA-AAAAA-AAAAA-AAAAA", email: "new@example.test", password: SAMPLE_PASSWORD, name: "New Person", device: "phone" }),
      };
      await post("/v1/entries", { ...other, rate: { ...other.rate, reason: "The bank used another rate" } });
      answers.invitation = await post("/v1/invitations");
      answers.entries = await get("/v1/entries");
      const { people } = await get("/v1/people");
      await post(`/v1/people/${people.find((p: { role: string }) => p.role === "viewer").userId}/remove`);
      answers.afterTheAccountantLeft = await get("/v1/entries");
      // The same payment once more: the question, the answer that it is the same one, and what an entry looks like once it is removed.
      const first = (answers.locked as { entryId: string }).entryId, again = { ...typed, rate, key: randomUUID() };
      answers.alike = await post("/v1/entries", again);
      answers.repeats = await post("/v1/entries", { ...again, sameAs: first });
      await post(`/v1/entries/${first}/void`, { reason: "Sample reason" });
      answers.removed = await get(`/v1/entries/${first}`);
      all[country] = answers;
    }
    return all;
  } finally { await server.close(); await db.close(); await rm(storageDir, { recursive: true, force: true }); }
}

if (process.argv[1] === new URL(import.meta.url).pathname) for (const [country, answers] of Object.entries(await collectAnswers())) {
  await writeFile(answersFile(country), `${JSON.stringify(answers, null, 1)}\n`);
  console.log(`${answersFile(country).pathname}: ${Object.keys(answers).length} answers`);
}
