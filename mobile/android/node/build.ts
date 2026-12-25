import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import type { CountryCode } from "@ledger/domain";
import { type Lang, localeFor } from "@ledger/i18n";
import { notesAr } from "../../../packages/i18n/src/notes-ar.ts";
import { toText } from "@ledger/files/to-text";

/**
 * npm run android:assets   Writes what the Android app takes from the rest of the repository, into build folders that are not committed:
 * the words of both languages, and the API for the sample. So no word and no rule is written twice.
 */
const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const dir = (path: string) => { mkdirSync(at(path), { recursive: true }); return at(path); };

/** The words that only a phone needs are in the iPhone app, side by side in both languages. */
function phoneWords(): Record<Lang, Record<string, string>> {
  const swift = readFileSync(at("../../ios/Ledger/Sources/LedgerCore/Text/Message.swift"), "utf8"), text = String.raw`"((?:[^"\\]|\\.)*)"`;
  const keys = new Map([...swift.matchAll(/case (\w+) = "([^"]+)"/g)].map((m) => [m[1]!, m[2]!]));
  const out: Record<Lang, Record<string, string>> = { en: {}, ar: {} };
  for (const m of swift.matchAll(new RegExp(String.raw`case \.(\w+):\s*\(\s*${text},\s*${text}\s*\)`, "g"))) { const key = keys.get(m[1]!)!; out.en[key] = JSON.parse(`"${m[2]}"`); out.ar[key] = JSON.parse(`"${m[3]}"`); }
  return out;
}
/** Only the Android app has these. */
const ANDROID: Record<Lang, Record<string, string>> = {
  en: { "back": "Back", "cancel": "Cancel", "home.add": "Add income or a cost", "docs.camera": "Photograph a statement", "sample.title": "Look around with sample data", "sample.start": "Try the sample", "sample.why": "Invented people, companies and money. Nothing is sent anywhere, and it starts again when you close the app. Do not enter your own data.", "sample.on": "Sample data", "sample.viewer": "Look as the accountant", "sample.owner": "Look as the freelancer", "sample.leave": "Leave the sample", "sample.no": "You have opened every sample statement.", "server.none": "This build has no server address yet. You can look around with the sample.", "ask.description": "What is this for?", "ask.rate": "What was the exchange rate?", "ask.rateSource": "Where does the rate come from?", "ask.reason": "Why is this rate different?", "ask.type": "Type the amount", "note.write": "Your question", "check.ask": "Ask a question", "check.ok": "Mark as checked", "remove": "Delete", "keep": "Keep it", "leave.ask": "Leave without saving this line?", "leave.stay": "Go on with it", "leave.go": "Leave", "date.less": "One day earlier", "date.more": "One day later", "ledger.csv": "Share as a CSV file", "file.waiting": "Files on this phone: {n}" },
  ar: { "back": "رجوع", "cancel": "إلغاء", "home.add": "إضافة دخل أو مصروف", "docs.camera": "صوّر كشف حساب", "sample.title": "جرّب ببيانات وهمية", "sample.start": "ابدأ التجربة", "sample.why": "أشخاص وشركات ومبالغ من الخيال. لا يُرسَل شيء إلى أي مكان، وتبدأ التجربة من جديد عند إغلاق التطبيق. لا تُدخل بياناتك.", "sample.on": "بيانات وهمية", "sample.viewer": "جرّب بصفتك المحاسب", "sample.owner": "جرّب بصفتك المستقل", "sample.leave": "الخروج من التجربة", "sample.no": "فتحت كل الكشوف التجريبية.", "server.none": "هذه النسخة ليس لها عنوان خادم بعد. يمكنك تجربة البيانات الوهمية.", "ask.description": "مقابل ماذا هذا المبلغ؟", "ask.rate": "كم كان سعر الصرف؟", "ask.rateSource": "ما مصدر السعر؟", "ask.reason": "لماذا يختلف هذا السعر؟", "ask.type": "اكتب المبلغ", "note.write": "سؤالك", "check.ask": "اطرح سؤالًا", "check.ok": "تمت المراجعة", "remove": "حذف", "keep": "الاحتفاظ به", "leave.ask": "هل تخرج دون حفظ هذا السطر؟", "leave.stay": "متابعة", "leave.go": "خروج", "date.less": "يوم أقدم", "date.more": "يوم أحدث", "ledger.csv": "مشاركة كملف CSV", "file.waiting": "ملفات على هذا الهاتف: {n}" },
};
export function words(lang: Lang): Record<string, string> { return { ...phoneWords()[lang], ...localeFor(lang, "GB").messages, ...ANDROID[lang] }; }
/** The notes that the rules carry in English, in Arabic. */
export const notes = (): Record<string, string> => notesAr;

export interface SamplePage { readonly id: string; readonly country: CountryCode; readonly file: string; readonly type: string; readonly text: string }
/** In the order they open. A photo needs a reader that is not on every machine, so the sample has files only. */
const PAGES: Readonly<Record<CountryCode, readonly string[]>> = {
  EG: ["d04-arabic.csv", "d10-statement-arabic.pdf", "d01-wallet-usd.csv", "d05-ambiguous-dates.csv"], GB: ["d08-statement-gbp.pdf", "d11-injected-statement.pdf", "d02-semicolon-eur.csv", "d03-messy-gbp.csv"], US: ["d09-payout-usd.pdf", "d06-no-currency.csv", "d07-odd-decimals.csv"],
};
export const pages = async (): Promise<SamplePage[]> => Promise.all(Object.entries(PAGES).flatMap(([country, files]) => files.map(async (file) => {
  const type = file.endsWith(".pdf") ? "application/pdf" : "text/csv";
  return { id: file.slice(0, 3), country: country as CountryCode, file, type, text: await toText(type, new Uint8Array(readFileSync(at(`../../../evals/fixtures/${file}`)))) };
})));
export async function sample(minify = true): Promise<string> {
  const r = await build({ entryPoints: [at("./sample.ts")], bundle: true, write: false, format: "iife", platform: "browser", target: "chrome90", charset: "utf8", minify, define: { PAGES: "globalThis.PAGES" } });
  return `globalThis.PAGES=${JSON.stringify(await pages())};\n${r.outputFiles[0]!.text}`;
}
if (import.meta.main) {
  const core = dir("../core/build/node/"), app = dir("../app/build/node/");
  writeFileSync(`${core}/words.json`, JSON.stringify({ en: words("en"), ar: words("ar") })); writeFileSync(`${core}/notes.json`, JSON.stringify(notes()));
  const js = await sample(); writeFileSync(`${app}/sample.js`, js); console.log(`Words and the sample (${Math.round(js.length / 1024)} KB) are written`);
}
