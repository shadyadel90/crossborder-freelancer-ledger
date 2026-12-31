/** Fills the local database with three invented freelancers, their accountants and a team: npm run seed:demo */
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { MockProvider } from "@ledger/ai";
import { type Database, openDatabase } from "@ledger/db";
import type { CountryCode, Currency, ProposedFields } from "@ledger/domain";
import { HISTORY, sampleRate } from "../../../evals/story.ts";
import { hashPassword } from "./password.ts";
import { buildServer } from "./server.ts";

export const SAMPLE_PASSWORD = "synthetic pass phrase";
const HOME = { EG: "EGP", GB: "GBP", US: "USD" } as const;
interface Sample {
  readonly owner: readonly [name: string, email: string];
  readonly accountant: readonly [name: string, email: string];
  /** A page, and how many of its last lines wait for a person. A line that the reader left a gap in waits as well. */
  readonly pages: readonly (readonly [file: string, waiting: number | "all"])[];
  readonly question: string;
  /** What the owner asks the team to find an accountant for. */
  readonly help?: string;
}
export const SAMPLES: Readonly<Record<CountryCode, Sample>> = {
  EG: {
    owner: ["نور السيد", "nour@example.test"], accountant: ["هالة منصور", "hala@example.test"],
    pages: [["d10-statement-arabic.pdf", 1], ["d01-wallet-usd.csv", 0], ["d15-receipt-arabic.png", 0], ["d04-arabic.csv", 2], ["d05-ambiguous-dates.csv", "all"]],
    question: "هل هذه الفاتورة عن سبتمبر أم أكتوبر؟", help: "هل النظام المبسط مناسب لعملي مع عملاء خارج مصر؟",
  },
  GB: {
    owner: ["Robin Hale", "robin@example.test"], accountant: ["Morgan Pike", "morgan@example.test"],
    pages: [["d03-messy-gbp.csv", 0], ["d02-semicolon-eur.csv", 1], ["d12-receipt-clean.png", 0], ["d08-statement-gbp.pdf", 0], ["d14-receipt-unreadable.jpg", "all"], ["d11-injected-statement.pdf", "all"]],
    question: "Is this one also in the September statement?", help: "Do sales to clients outside the UK count towards the VAT limit?",
  },
  US: {
    owner: ["Casey Lind", "casey@example.test"], accountant: ["Avery Stone", "avery@example.test"],
    pages: [["d09-payout-usd.pdf", 0], ["d07-odd-decimals.csv", 1], ["d13-receipt-blurred.jpg", 0], ["d06-no-currency.csv", "all"], ["d16-receipt-injected.png", "all"]],
    question: "Which client is this from?",
  },
};
export const TEAM = [["Dana Whitlock", "dana@example.test", "admin"], ["Sam Ferro", "sam@example.test", "support"]] as const;
/** Staged, and marked as such on every screen. Nobody real is on this list. The second one is offered to the owner in the UK. */
export const ACCOUNTANTS = [["EG", "SAMPLE-0001", ["ar", "en"]], ["GB", "SAMPLE-0002", ["en"]]] as const;

/** Everything goes through the routes that people use, so every rule holds and every step is in the history. */
/** Why the sample people may not come in, or null. Their password is printed in the repository, so they must never exist where strangers can reach them. */
export async function refuseSample(owner: Database["owner"], env: NodeJS.ProcessEnv): Promise<string | null> {
  if (env.LEDGER_HTTPS === "1" || env.LEDGER_PROXY) return "This is a server for real people. The sample people have a password that everyone can read.";
  // Invented people have an address that ends in .test, which can never be a real one.
  const real = await owner.query(`SELECT 1 FROM (SELECT email FROM users WHERE anonymized_at IS NULL UNION ALL SELECT email FROM staff) x
    WHERE email NOT LIKE '%.test' AND NOT EXISTS (SELECT 1 FROM users WHERE email = $1) LIMIT 1`, [SAMPLES.EG.owner[1]]);
  return real.rowCount ? "This database has other people in it. Give LEDGER_DATABASE another name for the sample people." : null;
}

export async function seedDemo(db: Database, storageDir: string, tell: (line: string) => void = () => {}, now?: () => Date): Promise<{ entries: number; waiting: number }> {
  const server = buildServer({ app: db.app, extractor: db.extractor, admin: db.admin, providers: [new MockProvider()], storageDir, ...(now ? { now } : {}) });
  const call = async (method: "GET" | "POST", url: string, token = "", payload?: object | Buffer, more: Record<string, string> = {}) => {
    const r = await server.inject({ method, url, ...(payload ? { payload } : {}), headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(Buffer.isBuffer(payload) ? { "content-type": "application/octet-stream" } : {}), ...more } });
    if (r.statusCode >= 400) throw new Error(`${method} ${url} answered ${r.statusCode}: ${r.body}`);
    return r.body.startsWith("{") ? r.json() : null;
  };
  const people = { password: SAMPLE_PASSWORD, device: "phone" };
  let entries = 0, waiting = 0, admin: Record<string, string> = {};
  try {
    for (const country of Object.keys(SAMPLES) as CountryCode[]) {
      const s = SAMPLES[country], home = HOME[country];
      const { token } = await call("POST", "/v1/accounts", "", { ...people, name: s.owner[0], email: s.owner[1], country });
      const withRate = (l: Record<string, unknown>) => {
        const f = { date: l.date, description: l.description, direction: l.direction, amount: l.amount, currency: l.currency } as ProposedFields;
        return { ...f, ...(f.currency === home ? {} : { rate: { rate: sampleRate(home, f.currency as Currency, f.date!).rate, source: "SAMPLE", asOf: f.date } }) };
      };
      const past: string[] = [];
      for (const h of HISTORY[country]) { past.push((await call("POST", "/v1/entries", token, { ...withRate({ ...h }), key: randomUUID() })).entryId); entries++; }
      for (const [file, left] of s.pages) {
        const bytes = await readFile(new URL(`../../../evals/fixtures/${file}`, import.meta.url));
        const { documentId } = await call("POST", "/v1/documents", token, bytes, { "x-file-name": file });
        await call("POST", `/v1/documents/${documentId}/extract`, token);
        const { extractionId, lines } = (await call("GET", `/v1/documents/${documentId}`, token)).reading;
        for (const [i, line] of lines.entries()) {
          if (left === "all" || i >= lines.length - left || [line.date, line.description, line.direction, line.amount, line.currency].includes(null)) { waiting++; continue; }
          await call("POST", `/v1/extractions/${extractionId}/lines/${i}/lock`, token, withRate(line));
          entries++;
        }
      }
      // One amount was typed wrong and put right.
      await call("POST", `/v1/entries/${past[1]}/correct`, token, { amount: `${Number.parseInt(HISTORY[country][1]!.amount!, 10) + 20}.00` });
      const { code } = await call("POST", "/v1/invitations", token);
      const accountant = (await call("POST", "/v1/invitations/accept", "", { ...people, code, name: s.accountant[0], email: s.accountant[1] })).token;
      for (const id of [past[0], past[2]]) await call("POST", `/v1/entries/${id}/checks`, accountant, { state: "checked" });
      await call("POST", `/v1/entries/${past[4]}/checks`, accountant, { state: "question", note: s.question });
      if (s.help) await call("POST", "/v1/help", token, { question: s.help, language: country === "EG" ? "ar" : "en" });
      tell(`${country}: ${s.owner[0]}, with ${s.accountant[0]} as the accountant`);
    }
    for (const [name, email, role] of TEAM) {
      await db.owner.query("SELECT app.staff_add($1, $2, $3, $4)", [email, name, role, await hashPassword(`${SAMPLE_PASSWORD} once`)]);
      const web = { "x-ledger-client": "web" }, signIn = await server.inject({ method: "POST", url: "/admin/v1/sessions", headers: web, payload: { email, password: `${SAMPLE_PASSWORD} once` } });
      await call("POST", "/admin/v1/me/password", "", { current: `${SAMPLE_PASSWORD} once`, password: SAMPLE_PASSWORD }, { ...web, cookie: String(signIn.headers["set-cookie"]).split(";")[0]! });
      if (role === "admin") admin = { ...web, cookie: String(signIn.headers["set-cookie"]).split(";")[0]! };
    }
    for (const [country, licence, languages] of ACCOUNTANTS) {
      const { accountantId } = await call("POST", "/admin/v1/accountants", "", { name: "Sample accountant", country, licence, issuer: "Sample register", languages, checkedOn: "2026-12-20" }, admin);
      if (country === "GB") await call("POST", `/admin/v1/requests/${(await call("GET", "/admin/v1/requests?country=GB", "", undefined, admin)).requests[0].id}/offer`, "", { accountantId }, admin);
    }
    return { entries, waiting };
  } finally { await server.close(); }
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const db = await openDatabase(process.env.LEDGER_DATABASE ?? "ledger_local");
  const no = await refuseSample(db.owner, process.env);
  if (no) { console.error(no); await db.close(); process.exit(1); }
  try {
    if ((await db.owner.query("SELECT 1 FROM users WHERE email = $1", [SAMPLES.EG.owner[1]])).rowCount) console.log("The sample people are here already. Nothing changed.");
    else {
      const { entries, waiting } = await seedDemo(db, process.env.LEDGER_STORAGE ?? new URL("../../../.storage", import.meta.url).pathname, console.log);
      console.log(`${entries} locked entries and ${waiting} lines that wait.`);
    }
    console.log(`\nStart with npm start, and sign in on http://127.0.0.1:8787\nPassword for everyone: ${SAMPLE_PASSWORD}\n`);
    for (const [country, s] of Object.entries(SAMPLES)) console.log(`  ${country}   ${s.owner[1].padEnd(22)} freelancer\n       ${s.accountant[1].padEnd(22)} accountant`);
    console.log(`\nThe team signs in on http://127.0.0.1:8787/admin`);
    for (const [, email, role] of TEAM) console.log(`       ${email.padEnd(22)} ${role}`);
  } finally { await db.close(); }
}
