import { DISCLAIMER, type RulePack, validatePack } from "../rule-pack.ts";

const MTD = "Sole traders in Making Tax Digital for Income Tax: qualifying income over 50,000 GBP from 6 April 2026, over 30,000 GBP from 6 April 2027, over 20,000 GBP from 6 April 2028.";

export const GB: RulePack = validatePack({
  id: "gb-self-assessment-demo",
  version: "2026.12-demo.2",
  country: "GB",
  homeCurrency: "GBP",
  timeZone: "Europe/London",
  status: "ILLUSTRATIVE_DEMO_ONLY",
  disclaimer: DISCLAIMER,
  taxYearStart: { month: 4, day: 6 },
  buckets: [
    {
      id: "income-tax", labelKey: "bucket.gb.income",
      concept: "Self Assessment income tax on trading profit, after a tax-free allowance",
      rateStatus: "ILLUSTRATIVE_NOT_OFFICIAL",
      bands: [
        { fromUnits: 0n, basisPoints: 0n },
        { fromUnits: 10_000n, basisPoints: 1_700n },
        { fromUnits: 40_000n, basisPoints: 3_300n },
      ],
    },
    {
      id: "national-insurance", labelKey: "bucket.gb.ni",
      concept: "National Insurance on self-employed profit, collected through the same return",
      rateStatus: "ILLUSTRATIVE_NOT_OFFICIAL",
      bands: [{ fromUnits: 0n, basisPoints: 0n }, { fromUnits: 10_000n, basisPoints: 500n }],
    },
  ],
  deadlines: [
    { id: "mtd-q1", labelKey: "deadline.gb.mtd", kind: "report", month: 8, day: 7, yearOffset: 0, weekend: "keep", confidence: "confirmed", citation: 2, appliesWhen: MTD },
    { id: "mtd-q2", labelKey: "deadline.gb.mtd", kind: "report", month: 11, day: 7, yearOffset: 0, weekend: "keep", confidence: "confirmed", citation: 2, appliesWhen: MTD },
    { id: "mtd-q3", labelKey: "deadline.gb.mtd", kind: "report", month: 2, day: 7, yearOffset: 1, weekend: "keep", confidence: "confirmed", citation: 2, appliesWhen: MTD },
    { id: "mtd-q4", labelKey: "deadline.gb.mtd", kind: "report", month: 5, day: 7, yearOffset: 1, weekend: "keep", confidence: "confirmed", citation: 2, appliesWhen: MTD },
    { id: "register", labelKey: "deadline.gb.register", kind: "register", month: 10, day: 5, yearOffset: 1, weekend: "keep", confidence: "confirmed", citation: 0, appliesWhen: "First return, or not registered yet." },
    { id: "online-return", labelKey: "deadline.gb.return", kind: "file", month: 1, day: 31, yearOffset: 2, weekend: "keep", confidence: "confirmed", citation: 0, appliesWhen: "Online Self Assessment return and the tax still owed for the year." },
    { id: "second-payment-on-account", labelKey: "deadline.gb.poa", kind: "pay", month: 7, day: 31, yearOffset: 2, weekend: "keep", confidence: "confirmed", citation: 1, appliesWhen: "Only when payments on account apply. They do not if last year's bill was under 1,000 GBP." },
  ],
  notes: [
    { text: "Qualifying income is what you were paid from self-employment and property before expenses, taken from an earlier return. It is not profit.", citation: 3 },
    { text: "Each quarterly update covers the tax year so far, from 6 April. It is a summary and not a tax return, and the return is still due on 31 January.", citation: 2 },
    { text: "For 2026 to 2027 HMRC gives no penalty points for a late quarterly update. After that each missed one earns a point, and four points cost 200 GBP. Late returns still count.", citation: 2 },
    { text: "Updates have to be sent with compatible software. Keepside is not compatible software and sends nothing to HMRC.", citation: 3 },
  ],
  citations: [
    { title: "Self Assessment tax returns: Deadlines", publisher: "GOV.UK", url: "https://www.gov.uk/self-assessment-tax-returns/deadlines", checkedOn: "2026-12-23", supports: "Register by 5 October, file online and pay by 31 January, second payment 31 July." },
    { title: "Understand your Self Assessment tax bill: Payments on account", publisher: "GOV.UK", url: "https://www.gov.uk/understand-self-assessment-bill/payments-on-account", checkedOn: "2026-12-23", supports: "Payments on account are due by 31 January and 31 July, and when they do not apply." },
    { title: "Use Making Tax Digital for Income Tax: Send quarterly updates", publisher: "GOV.UK", url: "https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/send-quarterly-updates", checkedOn: "2026-12-23", supports: "Quarterly updates are due on 7 August, 7 November, 7 February and 7 May, what one covers, and penalty points." },
    { title: "Use Making Tax Digital for Income Tax: Before you use this guide", publisher: "GOV.UK", url: "https://www.gov.uk/guidance/use-making-tax-digital-for-income-tax/before-you-use-this-guide", checkedOn: "2026-12-23", supports: "Income thresholds and start dates for quarterly updates, and what counts as income." },
  ],
  notConfirmed: [
    "Who is exempt from quarterly updates. The pages that were read do not say.",
    "Current tax bands, allowance and National Insurance rates. The pack does not contain them.",
    "Which exchange rate suits a given business. HMRC's forum asks for a just and reasonable rate and names no single one.",
  ],
});
