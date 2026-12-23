import { DISCLAIMER, type RulePack, validatePack } from "../rule-pack.ts";

export const EG: RulePack = validatePack({
  id: "eg-freelancer-demo",
  version: "2026.12-demo.1",
  country: "EG",
  homeCurrency: "EGP",
  timeZone: "Africa/Cairo",
  status: "ILLUSTRATIVE_DEMO_ONLY",
  disclaimer: DISCLAIMER,
  taxYearStart: { month: 1, day: 1 },
  buckets: [
    {
      id: "income-tax", labelKey: "bucket.eg.income",
      concept: "Personal income tax on freelance profit, foreign-currency receipts converted to EGP",
      rateStatus: "ILLUSTRATIVE_NOT_OFFICIAL",
      bands: [
        { fromUnits: 0n, basisPoints: 0n },
        { fromUnits: 100_000n, basisPoints: 700n },
        { fromUnits: 500_000n, basisPoints: 1_400n },
      ],
    },
    {
      id: "social-insurance", labelKey: "bucket.eg.social",
      concept: "Placeholder for social insurance a self-employed person may owe",
      rateStatus: "ILLUSTRATIVE_NOT_OFFICIAL",
      bands: [{ fromUnits: 0n, basisPoints: 300n }],
    },
  ],
  deadlines: [
    {
      id: "annual-return", labelKey: "deadline.eg.return", kind: "file", month: 3, day: 31, yearOffset: 1,
      weekend: "keep", confidence: "confirmed", citation: 0,
      appliesWhen: "Income tax return of a natural person. Confirmed for returns filed in 2024 and 2025; later years assume the same date.",
    },
  ],
  citations: [
    {
      title: "التزام الممولين بالمواعيد القانونية لتقديم إقراراتهم الضريبية عن ضريبة الدخل لعام ٢٠٢٤",
      publisher: "Egyptian Tax Authority",
      url: "https://eta.gov.eg/ar/news/altzam-almmwlyn-balmwayd-alqanwnyt-ltqdym-aqrarathm-aldrybyt-n-drybt-aldkhl-lam-2024",
      checkedOn: "2026-12-23",
      supports: "Natural persons file the 2024 income tax return by 31 March 2025.",
    },
    {
      title: "٣١ مارس اخر موعد لتقديم الاقرارات الضريبية الكترونيا للممولين من الأشخاص الطبيعيين",
      publisher: "Egyptian Tax Authority",
      url: "https://www.eta.gov.eg/ar/news/31-mars-akhr-mwd-ltqdym-alaqrarat-aldrybyt-alktrwnya-llmmwlyn-mn-alashkhas-altbyyyn",
      checkedOn: "2026-12-23",
      supports: "31 March was the last day for natural persons to file online in 2024.",
    },
    {
      title: "كيف يتم التعامل الضريبي مع أنشطة التجارة الإلكترونية، وصنّاع المحتوى، والعمل الحر (Freelancers)؟",
      publisher: "Egyptian Tax Authority",
      url: "https://eta.gov.eg/ar/node/1376",
      checkedOn: "2026-12-23",
      supports: "No separate tax law covers freelancing. The page points to laws 91 of 2005, 67 of 2016 and 6 of 2025.",
    },
  ],
  notConfirmed: [
    "The 31 March date for returns filed in 2027: no notice from the authority was found for that year.",
    "Which exchange rate the authority expects for foreign-currency receipts.",
    "Registration steps, VAT threshold and social insurance rules for freelancers.",
    "Current income tax brackets. The pack does not contain them.",
  ],
});
