import { DISCLAIMER, type RulePack, validatePack } from "../rule-pack.ts";

export const EG: RulePack = validatePack({
  id: "eg-freelancer-demo",
  version: "2026.12-demo.2",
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
      weekend: "keep", confidence: "confirmed", citation: 3,
      appliesWhen: "Income tax return of a natural person. The law says before 1 April, and the notices for 2024 and 2025 give 31 March.",
    },
  ],
  notes: [
    { text: "Whoever starts working asks for tax registration within 30 days of starting.", citation: 3 },
    { text: "Law 6 of 2025 offers a simplified system for a yearly turnover of up to 20 million EGP. Tax is then a small share of turnover and not of profit. This demo does not work it out.", citation: 4 },
    { text: "That system is closed to professional advice when 90 percent or more of the turnover comes from one or two clients. Whoever joins stays for five years.", citation: 4 },
    { text: "A service for a client outside Egypt is taxed at zero VAT when the provider is registered and the client is not in the country. Zero is a rate, so registration and returns still matter.", citation: 5 },
    { text: "The VAT law asks for registration from 500,000 EGP of turnover, and at any turnover for services in its table.", citation: 6 },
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
    {
      title: "Unified Tax Procedures Law 206 of 2020, in English", publisher: "Andersen in Egypt", url: "https://eg.andersen.com/wp-content/uploads/2025/09/Law-206-of-2020.pdf", checkedOn: "2026-12-23",
      supports: "Article 25: registration within 30 days. Article 31: a natural person files before 1 April. A translation by a private firm.",
    },
    {
      title: "القانون رقم ٦ لسنة ٢٠٢٥، الجريدة الرسمية", publisher: "Financial Regulatory Authority", url: "https://fra.gov.eg/wp-content/uploads/2025/05/alamiria_2025_6.pdf", checkedOn: "2026-12-23",
      supports: "Articles 1, 4, 5, 10 and 12 of law 6 of 2025: who can join, who cannot, for how long, and the shares of turnover.",
    },
    {
      title: "إصدار التعليمات التنفيذية رقم (٤٥) لسنة ٢٠٢٥ بشأن آلية تعامل المكلَّفين مع الخدمات المصدَّرة", publisher: "Egyptian Tax Authority", url: "https://www.eta.gov.eg/ar/news/asdar-altlymat-altnfydhyt-rqm-45-lsnt-2025-bshan-alyt-taml-almklwafyn-m-alkhdmat-almsdwart", checkedOn: "2026-12-23",
      supports: "When a service counts as exported and is taxed at zero, and when it does not.",
    },
    {
      title: "قانون رقم ٦٧ لسنة ٢٠١٦ وفقا لآخر تعديل", publisher: "Financial Regulatory Authority", url: "https://fra.gov.eg/wp-content/uploads/2025/01/قانون-رقم-67-لسنة-2016-وفقا-لاخر-تعديل.pdf", checkedOn: "2026-12-23",
      supports: "Articles 3, 16 and 41 of the VAT law: zero for exports, 500,000 EGP, and registration at any turnover for the table.",
    },
  ],
  notConfirmed: [
    "Which exchange rate the authority expects for foreign-currency receipts. The executive regulations of the income tax law were searched and give none.",
    "Whether a given freelance service is in the table of the VAT law. The copy that was read has no table.",
    "Law 150 of 2026, which is said to ask professionals for regular books. Only a press guide was read.",
    "Social insurance for people who work for themselves, under law 148 of 2019. The law was not read.",
    "Current income tax brackets. The pack does not contain them.",
  ],
});
