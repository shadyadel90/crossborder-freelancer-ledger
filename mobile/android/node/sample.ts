import {
  type CountryCode, type Currency, DISCLAIMER, type FxSnapshot, LedgerRefusal, type LockedEntry, type Money, PACKS, type ProposedFields,
  calculateSetAside, confirmFields, identitySnapshot, isIsoDate, lockEntry, parseRate, rateToString, reminderTimes, subtract, taxYearOf, toDecimal, upcomingDeadlines,
} from "@ledger/domain";
import { type Line, PERSON, Workspace } from "../../../apps/demo/src/store.ts";
import { DEMO_NOW, DEMO_TODAY } from "../../../apps/demo/src/data.ts";
import type { SamplePage } from "./build.ts";

/**
 * The API of `apps/api`, for the sample inside the Android app: the ledger, the reader and the arithmetic of this repository, with memory in place of Postgres.
 * It works out no figure of its own. The people, companies and money are invented, the clock stands still on one day, and all of it is gone when the app closes.
 */
interface Answer { status: number; body: unknown }
type Rate = { rate: string; source: string; asOf: string };
type Sent = ProposedFields & { rate?: Rate };
interface Page { id: string; file: string; text: string; type: string }
interface Check { state: "checked" | "question"; note: string | null; by: string; at: string }
const moneyOut = (m: Money) => ({ amount: toDecimal(m), currency: m.currency });
const PEOPLE = { owner: { en: "Sample freelancer", ar: "مستقل تجريبي" }, viewer: { en: "Sample accountant", ar: "محاسب تجريبي" } } as const;
type Role = keyof typeof PEOPLE;
const QUESTION = { en: "Which client is this from?", ar: "من أي عميل هذا؟" };

export class SampleServer {
  readonly #country: CountryCode; readonly #ws: Workspace; readonly #lang: "en" | "ar"; readonly #left: SamplePage[]; readonly #pages: Page[] = [];
  readonly #checks = new Map<string, Check>(); readonly #keys = new Set<string>(); readonly #settled = new Map<string, string>();
  constructor(country: CountryCode, pages: readonly SamplePage[]) {
    this.#country = country; this.#ws = new Workspace(country); this.#lang = country === "EG" ? "ar" : "en"; this.#left = pages.filter((p) => p.country === country);
    const past = this.#ws.ledger.history, by = PEOPLE.viewer[this.#lang];
    this.#checks.set(past[0]!.entryId, { state: "checked", note: null, by, at: DEMO_NOW }); this.#checks.set(past[4]!.entryId, { state: "question", note: QUESTION[this.#lang], by, at: DEMO_NOW });
  }
  get #home() { return this.#ws.pack.homeCurrency; }

  /** The rate that the person typed. The sample has a rate for every day of its own, marked as a sample, so nobody has to look one up to try the app. */
  #rate(currency: Currency, date: string, given?: Rate): FxSnapshot {
    if (currency === this.#home || !given) return this.#ws.snapshot({ currency, date });
    if (!isIsoDate(given.asOf) || given.asOf > DEMO_TODAY) throw new LedgerRefusal("BAD_RATE_DATE" as never, "Give the day the rate applied to");
    if (!given.source.trim()) throw new LedgerRefusal("RATE_SOURCE" as never, "Say where the rate comes from");
    let parsed: ReturnType<typeof parseRate>;
    try { parsed = parseRate(given.rate); } catch { throw new LedgerRefusal("BAD_RATE" as never, "Give the rate in digits, above zero"); }
    return { ...identitySnapshot(this.#home, DEMO_NOW), id: this.#ws.id("fx"), base: currency, quote: this.#home, ...parsed, source: given.source.trim(), asOf: `${given.asOf}T00:00:00.000Z` };
  }
  /** Only fields that a person sent get this far, and `confirmFields` is the only way to an entry. */
  #entry(sent: Sent, proposed: ProposedFields, id: string): LockedEntry {
    const { rate, date, description, direction, amount, currency } = sent;
    const c = confirmFields(PERSON, proposed, { date, description, direction, amount, currency }, { id: this.#ws.id("c"), at: DEMO_NOW });
    return lockEntry(PERSON, c, this.#rate(c.amount.currency, c.date, rate), { id, at: DEMO_NOW });
  }
  #setAside(taxYear = this.#ws.taxYear) {
    const pack = this.#ws.pack, t = this.#ws.ledger.totals(pack, taxYear), r = calculateSetAside(pack, t.receipts, t.expenses);
    return {
      disclaimer: DISCLAIMER, pack: { id: pack.id, version: pack.version }, taxYear, currency: this.#home, entries: this.#ws.ledger.effective.filter((e) => taxYearOf(pack, e.date) === taxYear).length,
      receipts: toDecimal(r.receipts), expenses: toDecimal(r.expenses), profit: toDecimal(r.profit), setAside: toDecimal(r.total), yours: toDecimal(r.yours),
      buckets: r.buckets.map((b) => ({ id: b.bucketId, labelKey: b.labelKey, amount: toDecimal(b.amount), bands: b.bands.map((x) => ({ from: toDecimal(x.from), to: x.to && toDecimal(x.to), inBand: toDecimal(x.inBand), basisPoints: Number(x.basisPoints) })) })),
    };
  }
  #deadlines() {
    const pack = this.#ws.pack;
    return upcomingDeadlines(pack, DEMO_TODAY).map((d) => ({ id: d.rule.id, labelKey: d.rule.labelKey, taxYear: d.taxYear, date: d.date, movedFrom: d.movedFrom, appliesWhen: d.rule.appliesWhen, confidence: d.rule.confidence, source: pack.citations[d.rule.citation], reminders: reminderTimes(d, pack) }));
  }
  #entryOut = (e: LockedEntry) => ({
    entryId: e.entryId, date: e.date, description: e.description, direction: e.direction, correctsEntryId: e.correctsEntryId, replaced: !this.#ws.ledger.effective.includes(e), lockedAt: e.lockedAt, confirmedAt: DEMO_NOW, edited: e.edited,
    readBy: this.#ws.readBy.get(e.entryId) ?? null, amount: moneyOut(e.amount), home: moneyOut(e.home), fx: { rate: rateToString(e.fx), source: e.fx.source, isSample: e.fx.isSample, asOf: e.fx.asOf, capturedAt: e.fx.capturedAt, reason: null }, check: this.#checks.get(e.entryId) ?? null,
  });
  #locked = (e: LockedEntry) => ({ entryId: e.entryId, amount: moneyOut(e.amount), home: moneyOut(e.home), rate: rateToString(e.fx), edited: e.edited });
  #lines = (id: string): readonly Line[] => this.#ws.readings.get(id)?.lines ?? [];
  #page(p: Page) {
    const r = this.#ws.readings.get(p.id);
    return { documentId: p.id, fileName: p.file, mediaType: p.type, uploadedAt: DEMO_NOW, deleteAfter: "2027-12-23", deleted: false, pages: 1, reading: r ? {
      extractionId: `read-${p.id}`, provider: r.result.provider, mode: r.result.mode, status: r.result.status, flags: [...new Set(r.result.flags.map((f) => f.rule))], text: r.text, trace: r.result.trace.map(({ stage, status, summary }) => ({ stage, status, summary })),
      lines: (r.result.extraction?.lines ?? []).map((l, i) => ({ ...l, entryId: this.#settled.get(`${p.id} ${i}`) ?? null })),
    } : null };
  }

  /** One request, with the paths and the answers of the API. */
  async handle(method: string, url: string, token: string | null, body: unknown): Promise<Answer> {
    const path = url.replace(/^\/v1\//, "").split("?")[0]!, ok = (x: unknown, status = 200): Answer => ({ status, body: x }), no = (status: number, code: string): Answer => ({ status, body: { error: { code } } });
    if (method === "POST" && path === "sessions") { const as = (body as { email: string }).email; return as in PEOPLE ? ok({ token: as, expiresAt: "2027-12-31T00:00:00.000Z" }, 201) : no(401, "WRONG_SIGN_IN"); }
    if (token === null || !(token in PEOPLE)) return no(401, "SIGN_IN");
    const role = token as Role, name = PEOPLE[role][this.#lang], call = `${method} ${path}`, [kind, id, what, n, last] = path.split("/");
    if (call === "GET me") return ok({ userId: role, email: `${role}@example.test`, name, role, country: this.#country, region: this.#ws.scope.regionId, homeCurrency: this.#home });
    if (call === "DELETE sessions") return ok(null, 204);
    if (call === "GET set-aside") return ok(this.#setAside());
    if (call === "GET deadlines") return ok({ disclaimer: DISCLAIMER, today: DEMO_TODAY, deadlines: this.#deadlines() });
    if (call === "GET entries") return ok({ entries: [...this.#ws.ledger.history].map((e, i) => [e, i] as const).sort(([a, i], [b, j]) => b.date.localeCompare(a.date) || j - i).map(([e]) => this.#entryOut(e)), next: null });
    if (call === "GET documents") return ok({ documents: this.#pages.map((p) => ({ documentId: p.id, fileName: p.file, mediaType: p.type, uploadedAt: DEMO_NOW, deleted: false, lines: this.#ws.readings.has(p.id) ? this.#lines(p.id).length : null, done: this.#ws.readings.has(p.id) ? this.#lines(p.id).filter((l) => l.entry).length : null })), next: null });
    if (call === "GET overview") {
      const w = this.#ws.waiting(), income = this.#ws.income();
      return ok({
        today: DEMO_TODAY, setAside: this.#setAside(), deadlines: this.#deadlines().slice(0, 3), questions: this.#ws.ledger.effective.filter((e) => this.#checks.get(e.entryId)?.state === "question").length,
        waiting: { count: w.length, lines: w.slice(0, 5).map((x) => ({ documentId: x.docId, extractionId: `read-${x.docId}`, line: x.index, fields: x.line.proposed })) },
        pages: { unread: this.#pages.filter((p) => !this.#ws.readings.has(p.id)).length, unreadable: this.#pages.filter((p) => this.#ws.readings.has(p.id) && !this.#lines(p.id).length).length },
        income: { months: income.months, rows: income.rows.map((r) => ({ currency: r.currency, original: toDecimal(r.original), home: toDecimal(r.home), byMonth: r.byMonth.map(toDecimal), waiting: r.waiting })) },
        conversions: this.#ws.ledger.effective.filter((e) => e.fx.base !== e.fx.quote).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4).map((e) => ({ entryId: e.entryId, date: e.date, direction: e.direction, amount: moneyOut(e.amount), home: moneyOut(e.home), rate: rateToString(e.fx), source: e.fx.source })),
      });
    }
    const page = kind === "documents" ? this.#pages.find((p) => p.id === id) : undefined;
    if (call === `GET documents/${id}`) return page ? ok(this.#page(page)) : no(404, "NOT_FOUND");
    if (call === `GET documents/${id}/page`) return page ? { status: 200, body: page.text } : no(404, "NOT_FOUND");
    try {
      if (call === `POST entries/${id}/checks`) {
        if (role !== "viewer") return no(403, "SECOND_PERSON");
        const { state, note } = body as { state: Check["state"]; note: string | null }; if (state === "question" && !note?.trim()) return no(422, "NOTE_NEEDED");
        const check = { state, note: note?.trim() || null, by: name, at: DEMO_NOW }; this.#checks.set(id!, check); return ok(check, 201);
      }
      if (role !== "owner") return no(403, "READ_ONLY");
      if (call === "POST documents") { // the next page of the sample. The bytes of a real file never get here.
        const p = this.#left.shift(); if (!p) return no(404, "NOT_FOUND");
        this.#pages.unshift({ id: p.id, file: p.file, text: p.text, type: p.type }); return ok({ documentId: p.id }, 201);
      }
      if (call === `POST documents/${id}/extract`) { if (!page) return no(404, "NOT_FOUND"); if (this.#ws.isSettled(page.id)) return no(409, "PAGE_SETTLED"); await this.#ws.read(page.id, page.text); return ok({ extractionId: `read-${page.id}` }, 201); }
      if (call === "POST preview") {
        const sent = body as Sent, entry = this.#entry(sent, sent, "preview"), pack = this.#ws.pack, taxYear = taxYearOf(pack, entry.date), before = this.#ws.ledger.totals(pack, taxYear), key = entry.direction === "in" ? "receipts" : "expenses";
        const after = { ...before, [key]: { ...before[key], minor: before[key].minor + entry.home.minor } }, total = (t: typeof before) => calculateSetAside(pack, t.receipts, t.expenses).total;
        return ok({ ...this.#locked(entry), disclaimer: DISCLAIMER, taxYear, setAside: moneyOut(total(after)), change: moneyOut(subtract(total(after), total(before))) });
      }
      if (kind === "extractions" && what === "lines" && last === "lock") {
        const doc = id!.slice(5), line = this.#lines(doc)[Number(n)]; if (!line) return no(404, "NOT_FOUND"); if (line.entry) return no(409, "ALREADY_DONE");
        line.entry = this.#entry(body as Sent, line.proposed, this.#ws.id("e")); this.#ws.ledger.append(line.entry); this.#ws.readBy.set(line.entry.entryId, "offline-mock"); this.#settled.set(`${doc} ${n}`, line.entry.entryId);
        return ok(this.#locked(line.entry), 201);
      }
      if (call === "POST entries") {
        const { key, ...sent } = body as Sent & { key?: string }; if (key && this.#keys.has(key)) return no(409, "ALREADY_DONE");
        const e = this.#entry(sent, sent, this.#ws.id("e")); this.#ws.ledger.append(e); if (key) this.#keys.add(key); return ok(this.#locked(e), 201);
      }
      if (call === `POST entries/${id}/correct`) {
        const old = this.#ws.ledger.history.find((e) => e.entryId === id); if (!old) return no(404, "NOT_FOUND"); if (this.#ws.ledger.history.some((e) => e.correctsEntryId === id)) return no(409, "ALREADY_CORRECTED");
        this.#ws.correct(old, (body as { amount: string }).amount); return ok(this.#locked(this.#ws.ledger.history.at(-1)!), 201);
      }
    } catch (error) { if (error instanceof LedgerRefusal) return no(422, error.code); throw error; }
    return no(404, "NOT_FOUND");
  }
}

/** What the app calls. Answers go back through the bridge, as JSON text. */
declare const Bridge: { answer(id: string, json: string): void } | undefined;
declare const PAGES: readonly SamplePage[];
const servers = new Map<CountryCode, SampleServer>();
Object.assign(globalThis, { sample: (id: string, country: CountryCode, method: string, url: string, token: string | null, body: string | null) => {
  if (!servers.has(country) || (method === "POST" && url === "/v1/reset")) servers.set(country, new SampleServer(country, PAGES));
  servers.get(country)!.handle(method, url, token, body === null ? undefined : JSON.parse(body)).then((a) => Bridge!.answer(id, JSON.stringify(a)), (e: unknown) => Bridge!.answer(id, JSON.stringify({ status: 500, body: { error: { code: "FAILED", why: String(e) } } })));
} });
