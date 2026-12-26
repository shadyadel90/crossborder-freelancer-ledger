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
    doc("d05", "Bank file with unclear dates", "ملف بنك تواريخه غير واضحة"),
    doc("d15", "Arabic receipt photo", "صورة إيصال عربي"),
    doc("d01", "Clean wallet export", "ملف محفظة مرتب"),
  ],
  GB: [
    doc("d08", "Bank statement, November", "كشف حساب نوفمبر"),
    doc("d11", "Bank statement with a hidden order", "كشف حساب فيه أمر مخفي"),
    doc("d02", "Bank file in euro", "ملف بنك باليورو"),
    doc("d03", "Bank file with a refund", "ملف بنك فيه مبلغ مسترد"),
    doc("d12", "Clear receipt photo", "صورة إيصال واضحة"),
    doc("d14", "Receipt too blurred to read", "إيصال غير واضح إطلاقًا"),
  ],
  US: [
    doc("d13", "Blurred, tilted receipt", "إيصال مائل ومشوش"),
    doc("d16", "Receipt with an order hidden in its note", "إيصال في ملاحظته أمر مخفي"),
    doc("d09", "Payout notice with a platform fee", "إشعار تحويل مع رسوم منصة"),
    doc("d06", "Bank file with no currency", "ملف بنك دون عملة"),
    doc("d07", "Payments in yen and dinars", "دفعات بالين والدينار"),
  ],
};
