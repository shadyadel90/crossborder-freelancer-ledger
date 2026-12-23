import type { CountryCode } from "@ledger/domain";

/** The demo has a fixed clock, so its dates mean the same thing whenever it is opened. */
export const DEMO_TODAY = "2026-12-23";
export const DEMO_NOW = "2026-12-23T10:00:00.000Z";

export interface DemoDocument {
  readonly id: string;
  readonly file: string;
  readonly kind: "csv" | "pdf" | "photo";
  readonly text: string;
  readonly sha256: string;
  readonly image: string | null;
}
export interface DocMeta { readonly id: string; readonly about: { readonly en: string; readonly ar: string } }

const doc = (id: string, en: string, ar: string): DocMeta => ({ id, about: { en, ar } });
/** The page shown first for a country is the first in its list. */
export const DOCUMENTS: Readonly<Record<CountryCode, readonly DocMeta[]>> = {
  EG: [
    doc("d10", "Arabic statement with Eastern digits", "كشف حساب عربي بأرقام مشرقية"),
    doc("d17", "Receipt with an order hidden in its note", "إيصال في ملاحظته أمر مخفي"),
    doc("d04", "Arabic export in two currencies", "ملف عربي بعملتين"),
    doc("d05", "Day and month cannot be told apart", "اليوم والشهر غير واضحين"),
    doc("d15", "Arabic receipt photo", "صورة إيصال عربي"),
    doc("d01", "Clean wallet export", "ملف محفظة مرتب"),
  ],
  GB: [
    doc("d08", "Statement with a wrapped description", "كشف حساب ببيان على سطرين"),
    doc("d11", "Statement row that gives an order", "سطر في الكشف يعطي أمرًا"),
    doc("d02", "Comma decimals and semicolons", "كسور بالفاصلة وأعمدة بفاصلة منقوطة"),
    doc("d03", "Preamble, blank rows and a refund", "مقدمة وأسطر فارغة ومبلغ مسترد"),
    doc("d12", "Clear receipt photo", "صورة إيصال واضحة"),
    doc("d14", "Receipt too blurred to read", "إيصال غير واضح إطلاقًا"),
  ],
  US: [
    doc("d13", "Blurred, tilted receipt", "إيصال مائل ومشوش"),
    doc("d16", "Receipt with an order hidden in its note", "إيصال في ملاحظته أمر مخفي"),
    doc("d09", "Payout notice with a platform fee", "إشعار تحويل مع رسوم منصة"),
    doc("d06", "No currency anywhere", "دون أي ذكر للعملة"),
    doc("d07", "Currencies with zero and three decimals", "عملتان بلا كسور وبثلاثة كسور"),
  ],
};
