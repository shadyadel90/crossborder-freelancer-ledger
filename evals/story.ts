/** The invented past of three freelancers, used by the demo page and by npm run seed:demo. */
import type { CountryCode, Currency, ProposedFields } from "@ledger/domain";

/** Invented rates, one set for each half of the year. */
const RATES: Record<"EGP" | "GBP" | "USD", readonly (readonly [from: string, Partial<Record<Currency, string>>])[]> = {
  EGP: [["2025-01-01", { USD: "49.5000", EUR: "56.2500", GBP: "65.7500", KWD: "161.0000", JPY: "0.3300", AED: "13.5000", SAR: "13.2500", BHD: "131.3000", JOD: "69.8000", TND: "16.2000" }], ["2026-07-01", { USD: "50.2500", EUR: "58.4000", GBP: "67.1000", KWD: "163.5000", JPY: "0.3350", AED: "13.7500", SAR: "13.4000", BHD: "133.3000", JOD: "70.9000", TND: "17.1000" }]],
  GBP: [["2025-01-01", { USD: "0.7600", EUR: "0.8550", EGP: "0.0152", KWD: "2.4700", JPY: "0.0050", AED: "0.2070", SAR: "0.2030", BHD: "2.0150", JOD: "1.0700", TND: "0.2490" }], ["2026-07-01", { USD: "0.7450", EUR: "0.8680", EGP: "0.0149", KWD: "2.4350", JPY: "0.0051", AED: "0.2030", SAR: "0.1990", BHD: "1.9750", JOD: "1.0500", TND: "0.2540" }]],
  USD: [["2025-01-01", { EUR: "1.1250", GBP: "1.3150", EGP: "0.0202", KWD: "3.2500", JPY: "0.0066", AED: "0.2720", SAR: "0.2670", BHD: "2.6500", JOD: "1.4100", TND: "0.3280" }], ["2026-07-01", { EUR: "1.1650", GBP: "1.3420", EGP: "0.0199", KWD: "3.2700", JPY: "0.0068", AED: "0.2720", SAR: "0.2670", BHD: "2.6500", JOD: "1.4100", TND: "0.3410" }]],
};
export const hasSampleRate = (home: "EGP" | "GBP" | "USD", base: Currency) => Object.hasOwn(RATES[home][0]![1], base);
export function sampleRate(home: "EGP" | "GBP" | "USD", base: Currency, date: string): { rate: string; asOf: string } {
  const table = RATES[home].filter(([from]) => from <= date).at(-1) ?? RATES[home][0]!;
  const rate = table[1][base];
  if (!rate) throw new Error(`No sample rate from ${base} to ${home}`);
  return { rate, asOf: `${date}T00:00:00.000Z` };
}

const f = (date: string, description: string, direction: "in" | "out", amount: string, currency: Currency): ProposedFields => ({ date, description, direction, amount, currency });
/** What the sample freelancer in each country has locked already. */
export const HISTORY: Readonly<Record<CountryCode, readonly ProposedFields[]>> = {
  EG: [
    f("2026-01-19", "Larkfield Robotics, invoice 98", "in", "2100.00", "USD"),
    f("2026-03-05", "Quillmoor Studio, invoice 3", "in", "1480.00", "EUR"),
    f("2026-04-22", "Larkfield Robotics, invoice 104", "in", "2100.00", "USD"),
    f("2026-05-11", "مكتب وكرسي، ورشة الأرز", "out", "8450.00", "EGP"),
    f("2026-07-14", "Larkfield Robotics, invoice 109", "in", "2400.00", "USD"),
    f("2026-08-02", "اشتراك برنامج التصميم السنوي", "out", "189.00", "USD"),
  ],
  GB: [
    f("2026-04-17", "Oxbow Lane Ltd, invoice 14", "in", "2850.00", "GBP"),
    f("2026-05-29", "Cinderpath Games, prototype", "in", "5200.00", "USD"),
    f("2026-07-08", "Oxbow Lane Ltd, invoice 17", "in", "3400.00", "GBP"),
    f("2026-08-20", "Laptop repair, Fernhill Workshop", "out", "164.50", "GBP"),
    f("2026-09-15", "Fenwick Papier, brand book", "in", "4100.00", "EUR"),
    f("2026-10-02", "Studio rent, October", "out", "320.00", "GBP"),
  ],
  US: [
    f("2026-01-28", "Mossgate contract 71", "in", "6400.00", "USD"),
    f("2026-03-12", "Mossgate contract 71, final", "in", "6400.00", "USD"),
    f("2026-04-30", "Brambleholt, advisory", "in", "3900.00", "GBP"),
    f("2026-06-18", "Coworking, half year", "out", "1080.00", "USD"),
    f("2026-08-06", "Pellworm Media, campaign", "in", "7250.00", "EUR"),
    f("2026-09-21", "Camera rental", "out", "415.80", "USD"),
  ],
};
