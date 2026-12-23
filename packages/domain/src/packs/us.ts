import { DISCLAIMER, type RulePack, validatePack } from "../rule-pack.ts";

const ESTIMATED = "Generally when at least 1,000 USD of tax is expected for the year after withholding and credits.";
const quarter = (id: string, month: number, day: number, yearOffset: 0 | 1) => ({
  id, labelKey: "deadline.us.estimated", kind: "pay" as const, month, day, yearOffset,
  weekend: "next-weekday" as const, confidence: "confirmed" as const, citation: 0, appliesWhen: ESTIMATED,
});

export const US: RulePack = validatePack({
  id: "us-schedule-c-demo",
  version: "2026.12-demo.2",
  country: "US",
  homeCurrency: "USD",
  timeZone: "America/Chicago",
  status: "ILLUSTRATIVE_DEMO_ONLY",
  disclaimer: DISCLAIMER,
  taxYearStart: { month: 1, day: 1 },
  buckets: [
    {
      id: "self-employment-tax", labelKey: "bucket.us.se",
      concept: "Self-employment tax worked out from Schedule C profit",
      rateStatus: "ILLUSTRATIVE_NOT_OFFICIAL",
      bands: [{ fromUnits: 0n, basisPoints: 1_300n }],
    },
    {
      id: "federal-income-tax", labelKey: "bucket.us.federal",
      concept: "Federal income tax on the same profit, paid through quarterly estimates",
      rateStatus: "ILLUSTRATIVE_NOT_OFFICIAL",
      bands: [
        { fromUnits: 0n, basisPoints: 0n },
        { fromUnits: 15_000n, basisPoints: 1_100n },
        { fromUnits: 60_000n, basisPoints: 2_300n },
      ],
    },
  ],
  deadlines: [
    quarter("estimate-q1", 4, 15, 0),
    quarter("estimate-q2", 6, 15, 0),
    quarter("estimate-q3", 9, 15, 0),
    quarter("estimate-q4", 1, 15, 1),
    { id: "1099-nec", labelKey: "deadline.us.1099", kind: "receive", month: 1, day: 31, yearOffset: 1, weekend: "next-weekday", confidence: "confirmed", citation: 1, appliesWhen: "Clients send Form 1099-NEC by this date. Income counts even when no form arrives." },
    { id: "annual-return", labelKey: "deadline.us.return", kind: "file", month: 4, day: 15, yearOffset: 1, weekend: "next-weekday", confidence: "confirmed", citation: 1, appliesWhen: "Form 1040 with Schedule C and Schedule SE." },
  ],
  // The two holidays that can fall on one of these dates. Every other one is on another day.
  holidays: [
    { name: "Birthday of Martin Luther King, Jr.", month: 1, weekday: 1, nth: 3, citation: 1 },
    { name: "Emancipation Day in the District of Columbia", month: 4, day: 16, citation: 4 },
  ],
  notes: [
    { text: "State tax is not in any figure here. Forty-one states tax wage income, eight have no income tax on individuals, and Washington taxes only capital gains.", citation: 5 },
    { text: "Each state sets its own dates and shares. California, as an example, asks for 30, 40, 0 and 30 percent of the year's estimate, from 500 USD of tax.", citation: 6 },
    { text: "A holiday of your own state can move a federal filing date for people who live there. It is not worked out here.", citation: 1 },
  ],
  citations: [
    { title: "Estimated tax: Frequently asked questions", publisher: "IRS", url: "https://www.irs.gov/faqs/estimated-tax", checkedOn: "2026-12-23", supports: "The four payment periods, the 1,000 USD test, and the move to the next business day." },
    { title: "Publication 509 (2027), Tax Calendars", publisher: "IRS", url: "https://www.irs.gov/pub/irs-pdf/p509.pdf", checkedOn: "2026-12-23", supports: "Dates in 2027: 15 January, 1 February, 15 April, 15 June, 15 September. The list of legal holidays, and what a statewide holiday does." },
    { title: "Manage taxes for your gig work", publisher: "IRS", url: "https://www.irs.gov/businesses/small-businesses-self-employed/manage-taxes-for-your-gig-work", checkedOn: "2026-12-23", supports: "Schedule C, Schedule SE, quarterly payments, and income without a 1099." },
    { title: "Yearly average currency exchange rates", publisher: "IRS", url: "https://www.irs.gov/individuals/international-taxpayers/yearly-average-currency-exchange-rates", checkedOn: "2026-12-23", supports: "Use the spot rate when the item is received; any posted rate used consistently is generally accepted." },
    { title: "Revenue Ruling 2015-13", publisher: "IRS", url: "https://www.irs.gov/pub/irs-drop/rr-15-13.pdf", checkedOn: "2026-12-23", supports: "Emancipation Day in the District of Columbia moves a federal date, also when it is kept on another day." },
    { title: "State Individual Income Tax Rates and Brackets, 2026", publisher: "Tax Foundation", url: "https://taxfoundation.org/data/all/state/state-income-tax-rates-2026/", checkedOn: "2026-12-23", supports: "How many states tax wages. A research group, not an authority." },
    { title: "Estimated tax payments", publisher: "California Franchise Tax Board", url: "https://www.ftb.ca.gov/pay/estimated-tax-payments.html", checkedOn: "2026-12-23", supports: "Who pays estimates in California, and the share due on each date." },
  ],
  notConfirmed: [
    "Current federal brackets and the self-employment rate. The pack does not contain them.",
    "State and city income tax. Neither is modelled.",
    "Dates that the IRS moves for one year, for example after a disaster.",
  ],
});
