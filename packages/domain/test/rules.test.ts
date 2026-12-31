import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { CURRENT, KEPT, NO_CHOICE, clockOf, figureOf, fileOf, levelOf, readRules, ruleCounts, rulesFor, rulesOn, workOut } from "@ledger/domain/rules";
import type { Rules } from "@ledger/domain/rules";
import { PACKS } from "../src/packs/index.ts";
import { COUNTRIES, COUNTRY_CODES } from "../src/countries.ts";
import { DISCLAIMER, deadlinesFor, exponentOf, isCurrency, money, parseDecimal, sum, toDecimal, zero } from "../src/index.ts";
import { random } from "./random.ts";

const folder = new URL("../rules/", import.meta.url);
type Json = any; // The tests break files on purpose, so no type can hold them.
const egypt = (): Json => JSON.parse(readFileSync(new URL("EG-2026.json", folder), "utf8"));

/** An invented country with one bucket. No number in it is from any law. */
const invented = (...buckets: Json[]): Json => ({
  country: "ZZ", taxYear: 2026, version: "2026.1", level: "official", currency: "EUR", timeZone: "UTC", taxYearStart: { month: 1, day: 1 },
  schemes: [{ id: "s", name: { en: "S", ar: "س" }, when: null, buckets: buckets.map((b, i) => ({ id: `b${i}`, kind: "income", name: { en: "B", ar: "ب" }, base: "profit", cite: [0], ...b })) }],
  notCounted: [{ en: "x", ar: "س" }], deadlines: [], suggestions: [], open: [],
  sources: [{ title: "t", publisher: "p", official: true, taxYear: 2026, url: "https://example.org/", checkedOn: "2026-12-27", supports: "s" }],
  examples: [{ scheme: "s", receipts: "0", expenses: "0", expect: Object.fromEntries(buckets.map((_, i) => [`b${i}`, "0"])) }],
});
const rate = (percent: string) => [{ bands: [[0, percent]] }];
const parts = (json: Json, receipts: string, expenses = "0") =>
  workOut(readRules(json), "s", parseDecimal(receipts, "EUR"), parseDecimal(expenses, "EUR")).buckets.map((b) => toDecimal(b.amount));

test("every worked example, by hand", () => {
  // Egypt 2026, normal. Up to 600,000 the bands under 400,000 give
  //   15,000 at 10% + 15,000 at 15% + 130,000 at 20% + 200,000 at 22.5% = 1,500 + 2,250 + 26,000 + 45,000 = 74,750.
  //   60,000 (100,000 less 40,000): 1,500 + 5,000 at 15% = 2,250.
  //   600,000: 74,750 + 200,000 at 25% = 124,750.
  // To 700,000 the zero band goes: 55,000 at 10% + 2,250 + 26,000 + 45,000 = 78,750.
  //   600,001: 78,750 + 200,001 at 25% = 128,750.25.   650,000: 78,750 + 62,500 = 141,250.
  // To 800,000: 70,000 at 15% + 26,000 + 45,000 = 81,500.   750,000: 81,500 + 87,500 = 169,000.
  // To 900,000: 200,000 at 20% + 45,000 = 85,000.   850,000: 85,000 + 112,500 = 197,500.
  // To 1,200,000: 400,000 at 22.5% = 90,000.   1,000,000: 90,000 + 150,000 = 240,000.
  // Above: 1,200,000 at 25% = 300,000.   1,500,000: 300,000 + 300,000 at 27.5% = 382,500.
  // Simplified, on everything received:
  //   499,999 at 0.4% = 1,999.996, so 2,000.00.   500,000 at 0.5% = 2,500, whatever the expenses.
  //   2,000,000 at 0.75% = 15,000.   3,000,000 at 1% = 30,000.   9,999,999 at 1% = 99,999.99.
  //   10,000,000 at 1.5% = 150,000.   20,000,000 at 1.5% = 300,000.
  //
  // United Kingdom 2026 to 2027. Income tax: 37,700 at 20% = 7,540. 49,730 at 40% = 19,892, so 27,432 at 100,000.
  //   Then 25,140 at 60% = 15,084, so 42,516 at 125,140. The page's own way agrees: no allowance, 37,700 at 20% + 87,440 at 40% = 42,516.
  // Class 4: 37,700 at 6% = 2,262, then 2%.
  //   12,000 (15,000 less 3,000): nothing.   30,000: 17,430 at 20% = 3,486, and at 6% = 1,045.80.
  //   60,000: 7,540 + 9,730 at 40% = 11,432. 2,262 + 9,730 at 2% = 2,456.60.
  //   110,000: 27,432 + 10,000 at 60% = 33,432. 2,262 + 59,730 at 2% = 3,456.60.
  //   125,140: 42,516. 2,262 + 74,870 at 2% = 3,759.40.
  //   150,000: 42,516 + 24,860 at 45% = 53,703. 2,262 + 99,730 at 2% = 4,256.60.
  //
  // United States 2026, single. Net earnings are 92.35% of profit. The full 15.3% on 184,500 = 28,228.50.
  //   433: 399.8755 is under 400, nothing.   434: 400.799 at 15.3% = 61.322..., so 61.32.
  //   50,000: 46,175 at 15.3% = 7,064.775. Taxable 50,000 - 16,100 - 3,532.3875 = 30,367.6125: 1,240 + 17,967.6125 at 12% = 3,396.1135.
  //     Together 10,460.8885, so 10,460.89, and the last cent goes to the larger remainder: 7,064.78 and 3,396.11.
  //   100,000: 92,350 at 15.3% = 14,129.55. Taxable 76,835.225: 5,800 + 26,435.225 at 22% = 11,615.7495.
  //   240,000: 221,640. 28,228.50 + 37,140 at 2.9% = 29,305.56. 21,640 at 0.9% = 194.76.
  //     Taxable 240,000 - 16,100 - 14,652.78 = 209,247.22: 41,024 + 7,472.22 at 32% = 43,415.1104.
  //   700,000: 646,450. 28,228.50 + 461,950 at 2.9% = 41,625.05. 446,450 at 0.9% = 4,018.05.
  //     Taxable 700,000 - 16,100 - 20,812.525 = 663,087.475: 192,979.25 + 22,487.475 at 37% = 201,299.61575.
  //
  // United Arab Emirates 2026. Nothing until receipts pass 1,000,000, then 9% of the profit above 375,000.
  //   1,000,001: 625,001 at 9% = 56,250.09.   1,200,000 less 300,000: 525,000 at 9% = 47,250.   300,000 of profit is under 375,000.
  //
  // Saudi Arabia 2026. Income tax: 80,000 at 20% = 16,000.   200,000.50 at 20% = 40,000.10.   600,000 at 20% = 120,000.   A loss: nothing.
  // Zakat on sales, whatever the expenses: an eighth and 15% are 27.5%, at 2.5%, and at least 500.
  //   1,000,000: 125,000 + 150,000 = 275,000 at 2.5% = 6,875, the guide's own example.   100,000: 27,500 at 2.5% = 687.50.
  //   40,000: 11,000 at 2.5% = 275, so 500.   50,000: 343.75, so 500, in a losing year too.   200,000: 55,000 at 2.5% = 1,375.
  //
  // Germany 2026. Income tax, cut to whole euros. Then the surcharge, 5.5% of the tax, or 11.9% of the tax above 20,350 when that is less.
  //   12,348: zero.   17,799: y = 0.5451, (914.51 * 0.5451 + 1,400) * 0.5451 = 1,034.87..., so 1,034.
  //   50,000: z = 3.2201, (173.10 * 3.2201 + 2,397) * 3.2201 + 1,034.87 = 9,513.46 + 1,034.87 = 10,548.33, so 10,548.
  //   69,878: z = 5.2079, 17,178.19 + 1,034.87 = 18,213.06, so 18,213.
  //   80,204: 33,685.68 - 11,135.63 = 22,550.05, so 22,550. 11.9% of 2,200 = 261.80, less than 5.5% of 22,550 = 1,240.25.
  //   120,000: 50,400 - 11,135.63 = 39,264.37, so 39,264. 5.5% = 2,159.52, less than 11.9% of 18,914 = 2,250.77.
  //   300,001: 135,000.45 - 19,470.38 = 115,530.07, so 115,530. 5.5% = 6,354.15.
  //
  // Kuwait 2026: no income tax on people.   Qatar: 10%. The guide's own example has 60,000 taxable, so 6,000. 70,000 gives 7,000.
  // Oman: 30,000 at 15% = 4,500, or at 3% = 900.   150,000.001 at 15% = 22,500.00015, so 22,500.000.
  //
  // Morocco 2026: 20,000 at 10% + 20,000 at 20% + 20,000 at 30% = 12,000 at 100,000, and the ministry's table gives 34,000 - 22,000 = 12,000.
  //   180,000: 12,000 + 27,200 = 39,200.   250,000: 39,200 + 70,000 at 37% = 65,100. The table: 92,500 - 27,400 = 65,100.   Simplified: 1% of receipts.
  //
  // India 2026 to 2027. 20,000 + 40,000 = 60,000 at 1,200,000, all of it given back.   1,210,000: 61,500, but no more than the 10,000 above 1,200,000. The cess is 4%.
  //   1,600,000: 120,000.   2,400,000: 120,000 + 80,000 + 100,000 = 300,000.   5,000,000: 300,000 + 2,600,000 at 30% = 1,080,000.
  //   6,000,000: 1,380,000 and 10% of it = 1,518,000.   Presumptive: half of 3,000,000 = 1,500,000: 60,000 + 45,000 = 105,000.   Half of 7,500,000: 300,000 + 405,000 = 705,000.
  //
  // Philippines 2026. 800,000: 22,500 + 80,000 = 102,500.   2,500,000: 402,500 + 150,000 = 552,500.   9,000,000: 2,202,500 + 350,000 = 2,552,500. Percentage tax: 3% of receipts.
  //   8%: 850,000 = 68,000, and 1,950,000 = 156,000. Both are the regulation's own examples.
  //
  // Canada 2026. The pension base is 9.9%, the first addition 2%, both from 3,500 to 74,600: 7,038.90 + 1,422 = 8,460.90, the page's own maximum. The second: 10,400 at 8% = 832, its maximum too.
  //   50,000: 4,603.50 + 930. Taxable 50,000 - 2,301.75 - 930 = 46,768.25, less 16,452 = 30,316.25 at 14% = 4,244.275, less 7% of 4,603.50 = 322.245: 3,922.03.
  //   85,000: taxable 85,000 - 3,519.45 - 1,422 - 832 = 79,226.55: 5,889.94 + 20,703.55 at 20.5% = 10,134.16775, less 492.723 = 9,641.44475.
  //   100,000: 15,000 at 20.5% = 3,075 more, 12,716.44475.
  //   200,000: taxable 194,226.55: 5,889.94 + 11,997.01 + 64,395 at 26% = 16,742.70 + 12,786.55 at 29% = 3,708.0995, together 38,337.7495, less 492.723 = 37,845.0265.
  //
  // Australia 2026 to 2027. The low income offset is in the bands: 700 off, and 5 or 1.5 cents a dollar more while it shrinks.
  //   29,000: 10,800 at 15% = 1,620 - 700 = 920. The levy: 989 at 10% = 98.90, the page's own example.   45,000: 4,020 - 325 = 3,695, and 900.
  //   50,000: 5,520 - 250 = 5,270, and 1,000.   66,667: 4,020 + 6,500.10 = 10,520.10, no offset left.   135,000: 31,020.   200,000: 51,370 + 4,500 = 55,870. The last two starts are the page's own.
  //
  // Ireland 2026. 20% of 44,000 = 8,800, less 4,000 = 4,800, then 40%.   100,000: 4,800 + 22,400 = 27,200.   150,000: 47,200.
  //   USC: 60.06 + 333.76 = 393.82 to 28,700, the manual's own lines.   13,001: 60.06 + 989 at 2% = 79.84.   44,000: 393.82 + 459 = 852.82.   100,000: 393.82 + 1,240.32 + 2,396.48 = 4,030.62.   150,000: 5,500 more.
  //   PRSI: 75% at 4.2% and 25% at 4.35%, together the 4.2375% of the page, and at least 650 from 5,000.   5,000: 157.50 + 54.375, so 492.50 in the second part.   44,000: 1,386 + 478.50.
  //
  // Nigeria 2026. 3,000,000: 2,200,000 at 15% = 330,000.   13,000,000: 330,000 + 1,620,000 + 1,000,000 at 21% = 2,160,000.   60,000,000: 330,000 + 1,620,000 + 2,730,000 + 5,750,000 + 2,500,000 = 12,930,000.
  // Kenya 2026. 288,000: 28,800, all of it the relief.   388,000: 25,000.   1,200,000: 25,000 + 812,000 at 30% = 268,600.   10,000,000: 25,000 + 1,683,600 + 1,170,000 + 140,000 = 3,018,600. Turnover tax and the levy: 1.5% each.
  // South Africa 2026 to 2027. 99,000 at 18% = 17,820, the rebate and the page's own threshold.   245,100: 44,118 - 17,820 = 26,298.   500,000: 79,998 + 116,900 at 31% = 116,237 - 17,820 = 98,417.   2,000,000: 666,339 + 54,630 - 17,820 = 703,149.
  //   Turnover: 950,000 gives 3,500, and 2,300,000 gives 12,500 + 27,000 = 39,500.
  // Singapore 2026. Under 35: 12,000 at 4% = 480, 18,000 gives 480 + 960 = 1,440, 80,000 at 8% = 6,400. Taxable 80,000 - 1,000 - 6,400 = 72,600: 550 + 32,600 at 7% = 2,832.
  //   Aged 37, 65,000 at 9% = 5,850, the tax office's own example. Taxable 58,150: 550 + 18,150 at 7% = 1,820.50.
  // France 2026. 66% of receipts by the scale. 50,000: 33,000, the page's own, so 1,977.69 + 3,421 at 30% = 3,003.99.   30,000: 19,800 at 11% above 11,600 = 902, less 897 - 45.25% of 902 = 488.845: 413.155.
  //   26,660: 17,595.60 gives 659.516, and 659.516 - 598.569 = 60.947, under 61, so nothing.   26,661: 61.05.
  // Italy 2026. 28,000: 7,299.60 at 26.07%. Taxable 20,700.40 at 23% = 4,761.092, less 500 = 4,261.092.   60,000: 15,642. Taxable 44,358: 6,440 + 16,358 at 33% = 11,838.14.   150,000: at most 122,295 at 26.07% = 31,882.3065.
  // Netherlands 2026. 50,000: 48,800 at 87.3% = 42,602.40. 13,900.67 + 3,719.40 at 37.56% = 15,297.68. Work credit 5,685 - 286 = 5,399, general credit 3,115 - 823 = 2,292, each part cut to whole euros: 7,606.68.
  //   160,000: no credits. 138,632.40 = 13,900.67 + 99,749.40 at 37.56% = 51,366.55, and 81,574 at 11.94% = 9,739.94. The next test does this by the page's own way.
  // Portugal 2026. 30,000: 21,000 at 21.4% = 4,494. Taxable 22,500 - 1,494 = 21,006: 1,017.724 + 645.24 + 1,086.957 + 3,168 at 23.6% = 747.648, together 3,497.569.   1,000: at least 240.
  // Spain 2026. 30,000: 27,900 a year is the step to 27,960, so 1,274.51 at 31.5% for twelve months = 4,817.65. Taxable 30,000 - 4,817.65 = 25,182.35 less 5% = 23,923.23: 655.50 + 930 + 3,723.23 at 15% = 2,143.98.
  // Poland 2026. 100,000: 1,649.82 and 138.47 for twelve months = 19,797.84 and 1,661.64, so 78,540.52. At 9% = 7,068.65. At 12% less 3,600 = 5,824.86. Linear: less 5,190.48, at 19% = 13,936.51.   Lump sum 60,000: 60,000 - 19,797.84 - 2,990.10 = 37,212.06 at 12% = 4,465.45.
  // Brazil 2026. 60,000: 12,000. Taxable 48,000 gives 2,694.15, the table's own reduction, so nothing.   75,000: 15,000. Taxable 60,000: 5,595.34 less 2,695 - 1,433 = 1,262: 4,333.28.   MEI: 86.05 for twelve months = 1,032.60.
  // New Zealand 2026 to 2027. 78,100: 1,638 + 37,900 at 17.5% = 6,632.50 + 24,600 at 30% = 7,380, so 15,650.50.   180,000: 101,900 at 33% = 33,627 more, 49,277.50. Levy: 156,641 at 1.75% = 2,741.2175, the tax office's own 2,741.22.
  // Malaysia 2026. Profit less 9,000. 44,000: 35,000 gives 150 + 450 = 600, less 400 = 200.   44,001: no rebate, 600 + 6% of 1 = 600.06.   59,000 and 109,000: 1,500 and 9,400, both in the tax office's own table.
  // Romania 2026. 57,000 is ANAF's own example: 25% of 48,600 = 12,150, 10% = 5,700, and 39,150 at 10% = 3,915.   10,000: 1,000, then 1,430 to reach 2,430, and 9,000 at 10% = 900: the 1,430 does not come off.
  //   97,200: 24,300 and 9,720, 63,180 at 10% = 6,318.   300,000: at most 291,600 at 10% = 29,160. 246,540 at 10% = 24,654.
  // Ukraine 2026. A year of the lowest contribution: 1,902.34 for twelve months = 22,828.08. Group 2: 20,752.80 + 10,376.40 + 22,828.08 = 53,957.28, the tax service's own total. Group 3 is 22,828.08 and 6% of receipts, also its own.
  //   General, 103,764: 80,935.92 is left, at 18% = 14,568.4656 and at 5% = 4,046.796.   500,000: 110,000, then 390,000 at 18% and 5%.   2,500,000: at most 2,075,280 at 22% = 456,561.60, then 2,043,438.40 at 18% and 5%.
  // Mexico 2026. 300,000: 22,282.2208 at 210,404, + 89,596 at 21.36% = 19,137.7056.   424,354: 67,981.9408, and the gazette has 67,981.92.   RESICO: 300,000 at 1%, 300,001 at 1.1%, 1,200,000 at 2%, 3,500,000 at 2.5%.
  // Indonesia 2026. Less 54 million: 60 million at 5% = 3 million, + 190 million at 15% = 31.5 million, + 250 million at 25% = 94 million.   Final: 300 million and 4,300 million at 0.5%.
  // Tunisia 2026. 20,000: 750 + 2,500 = 3,250, the code's own 16.25%.   50,000: + 3,000 + 3,300 + 3,600 = 13,150, its 26.30%.   70,000: + 7,600 = 20,750.   Flat: 80% of 100,000 = 80,000, so 24,750, and 0.5% = 400.   5,000: no tax, so the 300.
  // Pakistan, July 2026 to June 2027. 1,200,000: 90,000.   5,600,000: 90,000 + 80,000 + 480,000 + 960,000 = 1,610,000.   12,000,000: + 6,400,000 at 45% = 4,490,000, and a tenth of it.
  // Norway 2026. 150,000: 35,460 at 22% = 7,801.20. Insurance: 50,350 at 25% = 12,587.50, less than 10.8%.   600,000: 1,567.40 + 281,700 at 4% = 12,835.40, and 10.8% = 64,800.
  //   1,600,000: 1,567.40 + 16,270 + 34,941.85 + 81,832.80 + 132,800 at 17.8% = 23,638.40, together 158,250.45.
  // Malta 2026. 36.18 for 52 weeks = 1,881.36, and 83.89 = 4,362.28.   20,000: 15% = 3,000, and 600 + 1,000 = 1,600.   60,000 at 25% less 3,400 = 11,600, the page's own way.
  // Austria 2026. 60,000: 55,050 at 25.3% = 13,927.65, and at 1.53% + 12.95 for twelve months = 997.665. Taxable 60,000 - 14,925.315 - 4,950 = 40,124.685: 6,030.40 + 3,666.685 at 40% = 7,497.074.
  //   160,000: 97,020 at 25.3% = 24,546.06 and 1,639.806. Taxable 128,864.134: 36,150.32 + 24,005.134 at 50% = 48,152.887. Together 74,338.753, so 74,338.75, and the last cent goes to the larger remainder: 1,639.81 and 48,152.88.
  // Estonia 2026. 10,000: at least 3,508.56, four times the guide's 877.14.   30,000: 22,557 at 33% = 7,443.81, then 14,156.19 at 22% = 3,114.3618.   150,000: the guide's own maximum of 36,867.60.
  // Greece 2026. 260.77 for twelve months = 3,129.24.   20,000: 900 + 6,870.76 at 20% = 2,274.152.   50,000: 8,900 + 6,870.76 at 39% = 11,579.5964.   80,000: 16,700 + 16,870.76 at 44% = 24,123.1344.
  // Czechia 2026. 9,162, 16,745 and 27,139 for twelve months = 109,944, 200,940 and 325,668.
  // Tanzania 2026. 12,000,000: twelve times the page's 128,000 = 1,536,000, and 18,000,000 at 30% more = 6,936,000.   Turnover: 7,000,000 at 3% above 4,000,000 = 90,000, the act's own. 11,000,001 at 4% = 440,000.04.
  // Uganda, July 2026 to June 2027. 5,820,000: 180,000 + 225,000 = 405,000, the bill's own.   30,000,000: + 24,180,000 at 30% = 7,659,000.   150,000,000: 405,000 + 34,254,000 + 30,000,000 at 40% = 46,659,000.   Small business: 80,000 and 360,000 are the page's own, + 70,000,000 at 0.7% = 850,000.
  // Ghana 2026. 44,016: 48 + 120 + 6,090 = 6,258.   236,016: + 48,000 = 54,258.   700,000: + 109,195.20 + 35,000 = 198,453.20.
  // Vietnam 2026. Nothing at 1 billion.   2 billion: 5% = 100 million, and 1 billion at 2% = 20 million, or 500 million of profit at 15% = 75 million.   4 billion: 200 million, and 3 billion at 17% = 510 million.
  // Sri Lanka 2026 to 2027. Less 1,800,000. 1,500,000: 60,000 + 90,000 = 150,000.   2,500,000: + 120,000 + 150,000 = 420,000.   4,200,000: + 612,000 = 1,032,000.
  let ran = 0;
  for (const rules of [...CURRENT, ...KEPT]) for (const e of rules.examples) {
    const r = workOut(rules, e.scheme, parseDecimal(e.receipts, rules.currency), parseDecimal(e.expenses, rules.currency));
    for (const b of r.buckets) assert.equal(b.amount.minor, parseDecimal(e.expect[b.bucketId]!, rules.currency).minor, `${rules.country} ${e.scheme} ${e.receipts} ${b.bucketId}`);
    ran += 1;
  }
  assert.ok(ran >= 215);
});

test("Egypt: a level, a disclaimer, two names and lines for the screen", () => {
  const { rules } = rulesFor("EG", 2026);
  assert.equal(rules.level, "estimate"); // Social insurance is left out.
  assert.equal(rules.disclaimer, DISCLAIMER);
  const r = workOut(rules, "normal", parseDecimal("100000", "EGP"), parseDecimal("40000", "EGP")), b = r.buckets[0]!;
  assert.deepEqual([r.packId, r.packVersion, r.schemeId, b.name.ar], ["EG-2026", "2026.1", "normal", "ضريبة الدخل"]);
  assert.equal(b.taxable.minor, 6_000_000n);
  assert.deepEqual(b.bands.map((x) => x.inBand.minor), [4_000_000n, 1_500_000n, 500_000n, 0n, 0n, 0n]);
  assert.equal(r.yours.minor, 5_775_000n);
});
test("Egypt: one pound above 600,000 pays 4,000 more, as the law has it", () => {
  const { rules } = rulesFor("EG", 2026);
  const at = (s: string) => workOut(rules, "normal", parseDecimal(s, "EGP"), zero("EGP")).total.minor;
  assert.equal(at("600001") - at("600000"), 400_025n);
  assert.equal(at("600000.01") - at("600000"), 400_000n);
});
test("the United Kingdom: the shrinking allowance gives the same tax as the page's own way", () => {
  const { rules } = rulesFor("GB", 2026);
  assert.equal(rules.level, "official");
  // The page's way: take the allowance off first, less 1 for every 2 above 100,000. Then 37,700 at 20%, 40% to 125,140, 45% above.
  for (let profit = 0n; profit <= 200_000n; profit += 1_234n) {
    const lost = profit > 100_000n ? (profit - 100_000n) * 100n / 2n : 0n, allowance = lost > 1_257_000n ? 0n : 1_257_000n - lost;
    const taxable = profit * 100n > allowance ? profit * 100n - allowance : 0n, least = (a: bigint, b: bigint) => (a < b ? a : b);
    const over = profit > 125_140n ? (profit - 125_140n) * 100n : 0n, basic = least(taxable, 3_770_000n), higher = taxable - basic - over;
    const w = workOut(rules, "normal", money(profit * 100n, "GBP"), zero("GBP"));
    assert.equal(w.buckets[0]!.amount.minor, (basic * 20n + higher * 40n + over * 45n) / 100n, `${profit}`);
  }
});
test("the United States: an estimate, and nothing due under 400 of net earnings", () => {
  const { rules } = rulesFor("US", 2026);
  assert.equal(rules.level, "estimate"); // State tax is left out.
  const at = (s: string) => workOut(rules, "normal", parseDecimal(s, "USD"), zero("USD")).total.minor;
  // 433.13 at 92.35% = 399.9956.   433.14 at 92.35% = 400.0048, at 15.3% = 61.2007.
  assert.deepEqual([at("433.13"), at("433.14")], [0n, 6_120n]);
});
test("the United Arab Emirates: nothing at the limit, the tax one fils above it, and a relief that closes", () => {
  const { rules } = rulesFor("AE", 2026), at = (s: string, id = "normal") => figureOf(rules, { schemeId: id, own: null }, parseDecimal(s, "AED"), zero("AED"));
  assert.equal(rules.level, "official");
  assert.deepEqual([at("1000000").worked!.total.minor, at("1000000.01").worked!.total.minor], [0n, 5_625_000n]); // 625,000.01 at 9 percent
  assert.ok(rules.schemes[0]!.buckets[0]!.cite.some((n) => /no income tax on individuals/.test(rules.sources[n]!.supports)), "a zero needs a source too");
  assert.equal(at("3000000", "small-business-relief").worked!.total.minor, 0n);
  assert.deepEqual(at("3000000.01", "small-business-relief"), { worked: null, why: "CLOSED" });
});
test("Saudi Arabia: each of the two systems says who it is for", () => {
  const { rules } = rulesFor("SA", 2026);
  assert.equal(rules.level, "estimate"); // Social insurance could not be read.
  assert.deepEqual(rules.schemes.map((s) => [s.id, s.when !== null]), [["income-tax", true], ["zakat", true]]);
  assert.equal(workOut(rules, "zakat", zero("SAR"), parseDecimal("10", "SAR")).total.minor, 0n); // No sales, no minimum.
});
test("Germany: the curve gives the law's own lines, zone by zone", () => {
  const { rules } = rulesFor("DE", 2026);
  assert.equal(rules.level, "estimate"); // Health insurance is left out.
  // The law as it is written, in whole numbers, cut once at the end.
  const law = (x: bigint) => {
    if (x <= 12_348n) return 0n;
    if (x <= 17_799n) { const y = x - 12_348n; return (91_451n * y + 1_400n * 1_000_000n) * y / 10_000_000_000n; }
    if (x <= 69_878n) { const z = x - 17_799n; return ((17_310n * z + 2_397n * 1_000_000n) * z + 10_348_700_000_000n) / 10_000_000_000n; }
    return x <= 277_825n ? (42n * x - 1_113_563n) / 100n : (45n * x - 1_947_038n) / 100n;
  };
  const at = (x: bigint) => workOut(rules, "normal", money(x * 100n, "EUR"), zero("EUR")).buckets[0]!.amount.minor / 100n;
  for (const edge of [12_348n, 17_799n, 69_878n, 277_825n]) {
    for (let x = edge - 3n; x <= edge + 3n; x++) assert.equal(at(x), law(x), `${x}`);
    assert.ok(law(edge + 1n) - law(edge) <= 1n, `${edge}: the law does not jump`);
  }
  for (let x = 1n; x < 400_000n; x += 997n) assert.equal(at(x), law(x), `${x}`);
});
/** Every bucket of a profit in whole units, in minor units. */
const taxes = (country: string, profit: bigint, scheme = "normal") => { const { rules } = rulesFor(country, 2026); return workOut(rules, scheme, money(profit * 100n, rules.currency), zero(rules.currency)); };
/** Tax times 10,000 in minor units, for bands of whole units and hundredths of a percent. */
const law = (x: bigint, ...bands: [bigint, bigint][]) => bands.reduce((t, [from, rate], i) => { const end = bands[i + 1]?.[0] ?? x, top = x < end ? x : end; return top > from ? t + (top - from) * rate * 100n : t; }, 0n);
const near = (a: bigint, times: bigint, exact: bigint, why: string) => { const gap = a * times - exact; assert.ok(gap <= times && gap >= -times, `${why}: ${a}, not ${exact} / ${times}`); };

test("Ireland: official, one minimum over two insurance rates, and nothing under each limit", () => {
  assert.equal(rulesFor("IE", 2026).rules.level, "official");
  for (let x = 1n; x < 200_000n; x += 997n) {
    const [income, usc, early, late] = taxes("IE", x).buckets.map((b) => b.amount.minor) as [bigint, bigint, bigint, bigint];
    const tax = law(x, [0n, 2000n], [44_000n, 4000n]) - 4_000_000_000n; near(income, 10_000n, tax > 0n ? tax : 0n, `tax ${x}`);
    near(usc, 10_000n, x <= 13_000n ? 0n : law(x, [0n, 50n], [12_012n, 200n], [28_700n, 300n], [70_044n, 800n], [100_000n, 1100n]), `usc ${x}`);
    const whole = x * 42_375n * 10n; near(early + late, 100_000n, x < 5_000n ? 0n : whole > 6_500_000_000n ? whole : 6_500_000_000n, `prsi ${x}`);
  }
});
test("Australia: the offset in the bands gives the same tax as the page's own way", () => {
  assert.equal(rulesFor("AU", 2026).rules.level, "estimate"); // The levy limits are of the year before.
  for (const x of [18_200n, 22_866n, 22_867n, 37_500n, 45_000n, 66_666n, 66_667n, 66_668n, 135_000n, 190_000n, ...Array.from({ length: 250 }, (_, i) => BigInt(i) * 997n)]) {
    const plain = law(x, [0n, 0n], [18_200n, 1500n], [45_000n, 3000n], [135_000n, 3700n], [190_000n, 4500n]);
    const offset = 7_000_000n * 100n - law(x < 66_667n ? x : 66_667n, [0n, 0n], [37_500n, 500n], [45_000n, 150n]), tax = plain - (offset > 0n && x < 66_667n ? offset : 0n);
    const levy = law(x, [0n, 0n], [28_011n, 1000n]), full = x * 200n * 100n;
    assert.equal(taxes("AU", x).total.minor, ((tax > 0n ? tax : 0n) + (levy < full ? levy : full) + 5_000n) / 10_000n, `${x}`);
  }
});
test("India: nothing at 12 lakh, a soft start above it, and a surcharge that steps", () => {
  const at = (x: bigint, s?: string) => taxes("IN", x, s).buckets[0]!;
  assert.deepEqual([1_200_000n, 1_200_001n, 1_270_588n, 1_270_589n].map((x) => at(x).amount.minor), [0n, 100n, 7_058_800n, 7_058_835n]); // 60,000 + 15% of 70,589 = 70,588.35
  assert.deepEqual(at(1_210_000n).bands.map((b) => [b.inBand.minor, b.basisPoints]), [[120_000_000n, 0n], [1_000_000n, 10_000n]]);
  assert.deepEqual([at(5_000_000n).amount.minor, at(5_000_001n).amount.minor], [108_000_000n, 118_800_033n]); // 1,080,000.30 and 10 percent of it
  assert.equal(taxes("IN", 2_400_000n, "presumptive").total.minor, 0n);
});
test("Canada: half of the pension base comes off the income and half is a credit", () => {
  assert.equal(rulesFor("CA", 2026).rules.level, "estimate"); // No province is counted.
  const parts = taxes("CA", 90_000n).buckets.map((b) => toDecimal(b.amount));
  assert.deepEqual(parts.slice(0, 3), ["7038.90", "1422.00", "832.00"]); // The two maximums of the agency's pages: 8,460.90 and 832.
  assert.equal(taxes("CA", 3_500n).total.minor, 0n);
});
test("the Netherlands: the parts give the same tax as the three bands with a limit on what deductions save", () => {
  assert.equal(rulesFor("NL", 2026).rules.level, "estimate"); // No page says which profit the health contribution is on.
  const least = (a: bigint, b: bigint) => (a < b ? a : b), most = (a: bigint, b: bigint) => (a > b ? a : b);
  for (const x of [1n, 1_200n, 11_965n, 25_845n, 35_262n, 45_592n, 78_426n, 91_035n, 91_036n, 132_920n, 132_921n, ...Array.from({ length: 200 }, (_, i) => BigInt(i) * 997n)]) {
    // In thousandths of a euro. Then the tax times 10,000 more, and a lower benefit of 11.94 percent on deductions in the top band.
    const T = most(x - 1_200n, 0n) * 873n, over = most(x * 1000n - 78_426_000n, 0n), kept = most(T - 78_426_000n, 0n);
    const tax = least(T, 38_883_000n) * 3575n + most(least(T, 78_426_000n) - 38_883_000n, 0n) * 3756n + kept * 4950n + (over - kept) * 1194n;
    const work = x <= 11_965n ? x * 8324n : x <= 25_845n ? 99_600_000n + (x - 11_965n) * 31_009n : x <= 45_592n ? 530_000_000n + (x - 25_845n) * 1950n : most(568_500_000n - (x - 45_592n) * 6510n, 0n); // in 100,000ths
    const general = most(311_500_000n * 1000n - most(T - 29_736_000n, 0n) * 6398n, 0n) / 1000n;
    const exact = most(tax / 1000n * 10n - work - general, 0n), [a, b] = taxes("NL", x, "full-hours").buckets.map((p) => p.amount.minor) as [bigint, bigint];
    const gap = (a + b) * 1000n - exact; // Every credit is cut to whole euros, in four parts.
    assert.ok(gap <= 300_000n && gap >= -300_000n, `${x}: ${a + b}, not ${exact}`);
  }
});
test("France: nothing up to the brochure's own limit, and the reduction ends where the brochure says", () => {
  const at = (x: bigint) => taxes("FR", x, "micro").buckets[2]!.amount.minor;
  assert.deepEqual([at(26_660n), at(26_661n)], [0n, 6_105n]); // 17,595.60 and 17,596.26 of taxable income. The brochure has 17,596.
  // The reduction ends at 1,982 of tax. 45,000 of receipts: 29,700 taxable, 1,977.69 + 121 at 30% = 2,013.99, and nothing off.
  assert.equal(at(45_000n), 201_399n);
  assert.equal(taxes("FR", 26_661n, "micro").buckets.length, 3, "what is worked out on the way is not shown");
});
test("Spain, Portugal, Singapore, South Africa: the pages' own figures", () => {
  const table = (c: string, scheme: number, id: string) => rulesFor(c, 2026).rules.schemes[scheme]!.buckets.find((b) => b.id === id)!.tables!.at(-1)!.bands.map((b) => [b.from, b.rate] as [bigint, bigint]);
  assert.equal(law(23_900n, ...table("ES", 0, "irpf-state")), 2_140_500_000n); // 2,140.50
  assert.equal(law(86_634n, ...table("PT", 0, "irs")) / 86_634n / 100n, 3465n); // An average of 34.658 percent.
  assert.deepEqual([80_000n, 1_000_000n].map((x) => law(x, ...table("SG", 0, "income-tax"))), [33_500_000n * 100n, 1_991_500_000n * 100n]); // 3,350 and 199,150
  assert.deepEqual([383_100n, 1_878_600n].map((x) => law(x, ...table("ZA", 0, "income-tax")) / 1_000_000n), [79_998n, 666_339n]);
  assert.deepEqual([taxes("ZA", 99_000n).total.minor, taxes("ZA", 99_006n).total.minor], [0n, 108n]);
  // The steps of social security: one more euro of profit can cost more than a euro.
  assert.equal(taxes("ES", 16_775n, "andalusia").buckets[0]!.amount.minor - taxes("ES", 16_774n, "andalusia").buckets[0]!.amount.minor, 3_705n);
});
test("Poland and Brazil: a fixed amount is due with the first receipts, in a losing year too, and never without any", () => {
  const { rules } = rulesFor("PL", 2026), at = (r: string, e: string, s = "scale") => workOut(rules, s, parseDecimal(r, "PLN"), parseDecimal(e, "PLN"));
  assert.deepEqual(at("1", "500").buckets.map((b) => b.amount.minor), [1_979_784n, 166_164n, 519_048n, 0n]);
  assert.equal(at("0", "500").total.minor, 0n);
  assert.deepEqual(at("1", "0").buckets[0]!.bands, [], "no rate stands behind it");
  // The linear health contribution is 4.9 percent and at least the minimum, to two grosze: 5,190.48 starts to grow at 105,928.16, and the file has whole units.
  for (let x = 100_000n; x < 200_000n; x += 7_919n) {
    const n = x * 100n - 2_145_948n, real = n * 49n > 519_048n * 1000n ? n * 49n / 1000n : 519_048n, got = taxes("PL", x, "linear").buckets[2]!.amount.minor;
    assert.ok(got - real <= 2n && real - got <= 2n, `${x}: ${got}, not ${real}`);
  }
  assert.equal(taxes("BR", 60_000n, "self-employed").buckets[1]!.amount.minor, 0n);
});
test("Norway: the insurance is never more than a quarter of the income above the limit", () => {
  assert.equal(rulesFor("NO", 2026).rules.level, "official");
  for (const x of [1n, 99_650n, 99_651n, 175_440n, 175_441n, ...Array.from({ length: 300 }, (_, i) => BigInt(i) * 997n)]) {
    const full = x * 108n * 100n, most = x > 99_650n ? (x - 99_650n) * 250n * 100n : 0n; // In thousandths of an øre.
    const gap = taxes("NO", x).buckets[2]!.amount.minor * 1000n - (full < most ? full : most);
    assert.ok(gap <= 2000n && gap >= -2000n, `${x}: ${gap}`);
  }
});
test("Malta: official, and one more euro never costs more in the top step of social security", () => {
  assert.equal(rulesFor("MT", 2026).rules.level, "official");
  const social = (x: bigint) => taxes("MT", x).buckets[0]!.amount.minor;
  assert.deepEqual([909n, 910n, 12_543n, 29_081n, 29_082n, 90_000n].map(social), [0n, 188_136n, 188_136n, 436_215n, 436_228n, 436_228n]);
});
test("Vietnam: nothing at a billion of turnover, and closed above each limit", () => {
  const { rules } = rulesFor("VN", 2026), at = (n: bigint, id: string) => figureOf(rules, { schemeId: id, own: null }, money(n, "VND"), zero("VND"));
  assert.equal(at(1_000_000_000n, "turnover").worked!.total.minor, 0n);
  assert.equal(at(1_000_000_100n, "turnover").worked!.total.minor, 50_000_007n);
  assert.deepEqual(at(3_000_000_001n, "turnover"), { worked: null, why: "CLOSED" });
});
test("a country whose law has two ways waits for the person to choose", () => {
  for (const country of ["BR", "CZ", "ES", "FR", "GH", "ID", "IN", "KE", "MA", "MX", "NL", "OM", "PH", "PK", "PL", "QA", "SG", "TN", "TZ", "UA", "UG", "VN", "ZA"]) {
    const { rules } = rulesFor(country, 2026);
    assert.ok(rules.choose, country);
    assert.deepEqual(figureOf(rules, NO_CHOICE, money(100n, rules.currency), zero(rules.currency)), { worked: null, why: "CHOOSE" }, country);
  }
  // No file: the rates could not be read on an official page.
  assert.deepEqual(["BD", "BH", "HU", "IL", "JO", "TR"].map((c) => levelOf(c)), Array(6).fill("basic"));
});
test("the new files give the dates that the old packs give, with their holidays", () => {
  for (const country of ["GB", "US"] as const) {
    const { rules } = rulesFor(country, 2026), old = PACKS[country];
    const pack = {
      ...old, timeZone: rules.timeZone, taxYearStart: rules.taxYearStart, holidays: rules.holidays.map((h) => ({ ...h, name: h.name.en, citation: h.cite })),
      deadlines: rules.deadlines.map((d) => ({ ...d, labelKey: d.id, appliesWhen: d.when.en, confidence: "confirmed" as const, citation: d.cite })),
    };
    for (let year = 2010; year <= 2040; year++) assert.deepEqual(deadlinesFor(pack, year).map((d) => [d.rule.id, d.rule.kind, d.date]), deadlinesFor(old, year).map((d) => [d.rule.id, d.rule.kind, d.date]));
  }
});
test("the simplified system taxes turnover in a losing year, and gives no figure above its limit", () => {
  const { rules } = rulesFor("EG", 2026);
  const loss = workOut(rules, "simplified", parseDecimal("100000", "EGP"), parseDecimal("150000", "EGP"));
  assert.equal(loss.total.minor, 40_000n);
  assert.equal(loss.yours.minor, -5_040_000n);
  assert.throws(() => workOut(rules, "simplified", parseDecimal("20000000.01", "EGP"), zero("EGP")), /closed above/);
});
test("the parts equal the total, and the total and yours equal the profit", () => {
  const r = random(41);
  const all = [...CURRENT, readRules(chained())];
  for (const rules of all) for (const s of rules.schemes) for (let i = 0; i < 2000; i++) {
    const receipts = money(BigInt(r(2 ** 31)) % ((s.receiptsUpTo ?? 10n ** 9n) * 10n ** BigInt(exponentOf(rules.currency))), rules.currency), expenses = money(BigInt(r(2 ** 27)), rules.currency);
    const w = workOut(rules, s.id, receipts, expenses);
    assert.equal(sum(w.buckets.map((b) => b.amount), rules.currency).minor, w.total.minor);
    assert.equal(w.total.minor + w.yours.minor, w.profit.minor);
  }
});
test("refuses an unknown scheme, another currency and a negative total", () => {
  const rules = readRules(invented({ tables: rate("10") })), eur = parseDecimal("1", "EUR");
  assert.throws(() => workOut(rules, "x", eur, eur), /no scheme x/);
  assert.throws(() => workOut(rules, "s", parseDecimal("1", "USD"), eur), /works in EUR/);
  assert.throws(() => workOut(rules, "s", money(-1n, "EUR"), eur), /positive/);
});

/** Four percentages in a row, the longest chain the scale holds. */
const chained = () => invented({ share: "92.35", tables: rate("15.31") }, { minus: [{ bucket: "b0", share: "50.01" }], tables: rate("20.03") });

test("share, deduct and minus", () => {
  // 1,000 at 90% = 900, less 100 = 800, at 10% = 80. Then 1,000 less half of 80 = 960, at 20% = 192.
  assert.deepEqual(parts(invented({ share: "90", deduct: 100, tables: rate("10") }, { minus: [{ bucket: "b0", share: "50" }], tables: rate("20") }), "1000"), ["80.00", "192.00"]);
  assert.deepEqual(parts(invented({ deduct: 2000, tables: rate("10") }), "1000"), ["0.00"]);
  // 1 at 92.35% at 15.31% = 0.1413878..., and (1 - 0.1413878 at 50.01%) at 20.03% = 0.1861371... Together 0.33 after one rounding.
  const w = workOut(readRules(chained()), "s", parseDecimal("1", "EUR"), zero("EUR"));
  assert.equal(w.total.minor, 33n);
});
test("credit, minimum, maximum and receiptsOver", () => {
  const b = { tables: rate("10"), credit: 50 };
  assert.deepEqual(parts(invented(b), "1000"), ["50.00"]);
  assert.deepEqual(parts(invented(b), "100"), ["0.00"]); // A credit is never paid out.
  assert.deepEqual(parts(invented({ ...b, minimum: 30 }), "100"), ["30.00"]);
  assert.deepEqual(parts(invented({ ...b, minimum: 30 }), "100", "100"), ["0.00"]); // No profit, no minimum.
  assert.deepEqual(parts(invented({ tables: rate("10"), maximum: 70 }), "1000"), ["70.00"]);
  const over = invented({ tables: rate("10"), minimum: 5, receiptsOver: 1000 });
  assert.deepEqual(parts(over, "1000"), ["0.00"]);
  assert.deepEqual(parts(over, "1000.01"), ["100.00"]);
});
test("a credit from another bucket, a shared minimum, a start at a profit, and a soft start", () => {
  // 10% of 1,000 = 100. Then 20% of 1,000 = 200, less half of the 100 = 150. A credit is never paid out.
  const credit = invented({ tables: rate("10") }, { tables: rate("20"), creditOf: [{ bucket: "b0", share: "50" }] });
  assert.deepEqual(parts(credit, "1000"), ["100.00", "150.00"]);
  assert.deepEqual(parts(invented({ tables: rate("50") }, { tables: rate("10"), creditOf: [{ bucket: "b0", share: "50" }] }), "1000"), ["500.00", "0.00"]);
  // 1% and 2% of 1,000 are 10 and 20, and together at least 50. Under a profit of 500 nothing starts, and expenses count.
  const shared = invented({ tables: rate("1"), profitFrom: 500 }, { tables: rate("2"), profitFrom: 500, minimumWith: { buckets: ["b0"], amount: 50 } });
  assert.deepEqual([parts(shared, "1000"), parts(shared, "2000"), parts(shared, "500"), parts(shared, "499.99"), parts(shared, "1000", "600")], [["10.00", "40.00"], ["20.00", "40.00"], ["5.00", "45.00"], ["0.00", "0.00"], ["0.00", "0.00"]]);
  // 20% of the whole, but no more than what is above 1,000: 100 at 1,100, and 260 at 1,300.
  const soft = invented({ tables: rate("20"), atMostAbove: 1000 });
  assert.deepEqual([parts(soft, "1000"), parts(soft, "1100"), parts(soft, "1300")], [["0.00"], ["100.00"], ["260.00"]]);
  const no = (b: Json, why: RegExp) => assert.throws(() => readRules(invented({ tables: rate("10") }, b)), why);
  no({ tables: rate("1"), creditOf: [{ bucket: "b1", share: "50" }] }, /creditOf\[0\]: b1 is not an earlier bucket/);
  no({ tables: rate("1"), minimumWith: { buckets: ["b1"], amount: 5 } }, /b1 is not an earlier bucket/);
  no({ tables: rate("1"), minimumWith: { buckets: [], amount: 5 } }, /each earlier bucket once/);
  no({ tables: rate("1"), atMostAbove: 5, atMostShare: "1" }, /not beside atMostShare/);
  no({ curve, atMostAbove: 5 }, /for tables only/);
});
test("a fixed amount, and a bucket that is only worked out for the others", () => {
  const fixed = invented({ tables: [{ add: "120.55", bands: [[0, "0"], [500, "10"]] }] });
  assert.deepEqual([parts(fixed, "1000"), parts(fixed, "400"), parts(fixed, "400", "900"), parts(fixed, "0", "900")], [["170.55"], ["120.55"], ["120.55"], ["0.00"]]);
  // A step from one fixed amount to the next has to be said.
  const step = invented({ tables: [{ upTo: 100, add: "10", bands: [[0, "0"]] }, { add: "20", bands: [[0, "0"]] }] });
  assert.throws(() => readRules(step), /the figure jumps here/);
  step.schemes[0].steps = true; assert.deepEqual([parts(step, "100"), parts(step, "101")], [["10.00"], ["20.00"]]);
  // 50 off, less 5% of what is above 200. It is a credit, so it is neither in the parts nor in the total.
  const credit = invented({ aside: true, tables: [{ bands: [[0, "0"], [200, "5"], [1200, "0"]] }] }, { aside: true, tables: [{ add: "50", bands: [[0, "0"]] }], creditOf: [{ bucket: "b0", share: "100" }] }, { tables: rate("20"), creditOf: [{ bucket: "b1", share: "100" }] });
  credit.examples[0].expect = { b2: "0" };
  assert.deepEqual([parts(credit, "200"), parts(credit, "1000"), parts(credit, "2000")], [["0.00"], ["190.00"], ["400.00"]]);
  assert.equal(workOut(readRules(credit), "s", parseDecimal("1000", "EUR"), zero("EUR")).total.minor, 19_000n);
  assert.throws(() => readRules(invented({ aside: true, tables: rate("10") })), /needs a bucket/);
  assert.throws(() => readRules(invented({ aside: "yes", tables: rate("10") })), /true or false/);
  assert.throws(() => readRules(invented({ tables: [{ add: 5, bands: [[0, "0"]] }] })), /a fixed amount is text/);
  assert.throws(() => readRules(invented({ tables: [{ add: "5.001", bands: [[0, "0"]] }] })), /a fixed amount is text/);
});
test("a tax on a tax, a cap as a share, and a minimum on receipts", () => {
  // 10% of 1,000 = 100, nothing on the first 40 of it, 50% of the rest = 30, but never more than 20% of the 100 = 20. At 60: 50% of 20 = 10, under 12.
  const extra = { base: "bucket", of: "b0", tables: [{ bands: [[0, "0"], [40, "50"]] }], atMostShare: "20" }, file = invented({ tables: rate("10") }, extra);
  assert.deepEqual([parts(file, "1000"), parts(file, "600"), parts(file, "400")], [["100.00", "20.00"], ["60.00", "10.00"], ["40.00", "0.00"]]);
  const shown = (receipts: string) => workOut(readRules(file), "s", parseDecimal(receipts, "EUR"), zero("EUR")).buckets[1]!.bands.map((b) => b.basisPoints);
  assert.deepEqual([shown("1000"), shown("600")], [[2000n], [0n, 5000n]]);
  const floor = invented({ base: "receipts", tables: rate("1"), minimum: 50 });
  assert.deepEqual([parts(floor, "100", "300"), parts(floor, "0", "300")], [["50.00"], ["0.00"]]);
  const no = (b: Json, why: RegExp, first: Json = { tables: rate("10") }) => assert.throws(() => readRules(invented(first, b)), why);
  no({ ...extra, of: "b1" }, /b1 is not an earlier bucket/);
  no({ ...extra, of: undefined }, /of goes with the base bucket/);
  no({ of: "b0", tables: rate("1") }, /of goes with the base bucket/);
  no({ base: "bucket", of: "b0", curve, atMostShare: "5" }, /for tables only/);
  no({ base: "bucket", of: "b0", tables: rate("30") }, /more than the whole/, { tables: rate("80") }); // 80 percent and 30 percent of it are 104.
});
const curve = [
  { from: 0, square: "0", line: "0", plus: "0" },
  { from: 10000, square: "500", line: "1000", plus: "0" },
  { from: 20000, square: "0", line: "2000", plus: "1500.5" },
];
test("a curve, with invented numbers", () => {
  // 15,000: y = 0.5, (500 * 0.5 + 1,000) * 0.5 = 625.   20,000: y = 1, 1,500, still the zone below.
  // 30,000: y = 1, 2,000 + 1,500.5 = 3,500.5, cut to 3,500.   12,345: y = 0.2345, (117.25 + 1,000) * 0.2345 = 261.995..., cut to 261.
  for (const [profit, tax] of [["10000", "0.00"], ["12345", "261.00"], ["12345.99", "261.00"], ["15000", "625.00"], ["20000", "1500.00"], ["30000", "3500.00"]] as const) assert.deepEqual(parts(invented({ curve }), profit), [tax], profit);
  // A curve ends in whole units, so percentages of it start a new chain.
  assert.deepEqual(parts(invented({ curve }, { minus: [{ bucket: "b0", share: "100" }], tables: rate("10") }), "15000"), ["625.00", "1437.50"]);
});

test("refuses each kind of bad file, and says where", () => {
  const bad = (change: (f: Json) => void, why: RegExp) => { const f = egypt(); change(f); assert.throws(() => readRules(f), (e: Error) => { assert.match(e.message, why); assert.match(e.message, /^\S+@\S+, \S+: /); return true; }); };
  const bucket = (f: Json) => f.schemes[0].buckets[0], tables = (f: Json) => bucket(f).tables;
  readRules(egypt());
  // 1. Sources of a figure.
  bad((f) => { delete bucket(f).cite; }, /EG-2026@2026\.1, schemes\[0\]\.buckets\[0\]: has no source/);
  bad((f) => { bucket(f).cite = [99]; }, /source 99 is not in the file/);
  bad((f) => { f.deadlines[0].cite = 99; }, /deadlines\[0\]\.cite: source 99/);
  bad((f) => { f.suggestions[0].cite = 99; }, /suggestions\[0\]\.cite: source 99/);
  // 2. Each source.
  bad((f) => { f.sources[0].url = "http://example.org"; }, /https address/);
  bad((f) => { f.sources[0].publisher = ""; }, /publisher: needs text/);
  bad((f) => { f.sources[0].checkedOn = "2026-02-30"; }, /date it was read/);
  // 3 and 4. The level.
  bad((f) => { f.level = "official"; f.notCounted[0].most = false; f.sources[0].official = false; }, /not the authority's own/);
  bad((f) => { f.level = "official"; f.notCounted[0].most = false; f.sources[1].taxYear = 2025; }, /this source is for 2025/);
  bad((f) => { f.level = "official"; }, /most freelancers pay/);
  bad((f) => { f.notCounted[0].most = false; }, /says estimate, and the content is official/);
  bad((f) => { f.level = "basic"; }, /says basic and holds a figure/);
  bad((f) => { f.schemes = []; f.examples = []; }, /says estimate and holds no figure/);
  // 5. What is not counted.
  bad((f) => { delete f.notCounted; }, /notCounted is missing/);
  bad((f) => { f.notCounted = []; }, /must say what is not counted/);
  // 6. Rates.
  bad((f) => { tables(f)[0].bands[2][0] = 40000; }, /bands must rise/);
  bad((f) => { tables(f)[0].bands[0][0] = 1; }, /start at zero/);
  bad((f) => { tables(f)[5].bands[1][1] = "100.01"; }, /0 to 100 percent/);
  bad((f) => { tables(f)[5].bands[1][1] = 27.5; }, /percentage is text/);
  bad((f) => { tables(f)[5].bands[1][1] = "-1"; }, /percentage is text/);
  bad((f) => { f.schemes[0].buckets.push({ ...bucket(f), id: "two", tables: [{ bands: [[0, "80"]] }] }); }, /more than the whole/);
  // 7. A review.
  bad((f) => { f.reviewedBy = "someone"; }, /reviewedBy: a file cannot say it was reviewed/);
  bad((f) => { f.open[0].en = "Reviewed by an accountant"; }, /open\.0\.en: a file cannot say/);
  // Shapes.
  bad((f) => { f.schemes[0].steps = false; }, /tables\[1\]: the figure jumps here/);
  bad((f) => { f.schemes[1].buckets[0].tables = [{ bands: [[0, "1"]] }]; }, /says steps and has none/);
  bad((f) => { tables(f)[1].bands = [[0, "1"]]; }, /would pay less/);
  bad((f) => { tables(f)[5].upTo = 2000000; }, /last table must have no limit/);
  bad((f) => { tables(f)[1].upTo = 600000; }, /limits must rise/);
  bad((f) => { bucket(f).curve = curve; }, /either tables or a curve/);
  bad((f) => { bucket(f).minus = [{ bucket: "later", share: "50" }]; }, /not an earlier bucket/);
  bad((f) => { bucket(f).maxmum = 5; }, /does not know "maxmum"/);
  bad((f) => { delete f.schemes[0].name.ar; }, /ar is missing/);
  bad((f) => { f.examples = f.examples.filter((e: Json) => e.scheme === "normal"); }, /simplified has no worked example/);
  bad((f) => { f.deadlines[0].month = 2; }, /not a day of every year/);
  bad((f) => { f.currency = "XXX"; }, /XXX is not supported/);
  bad((f) => { f.timeZone = "Africa/Nowhere"; }, /timeZone/);
  bad((f) => { f.version = "2025.1"; }, /must look like 2026\.1/);
  // Holidays.
  const us = (): Json => JSON.parse(readFileSync(new URL("US-2026.json", folder), "utf8"));
  for (const [change, why] of [
    [(f: Json) => { f.holidays[0].cite = 99; }, /holidays\[0\]\.cite: source 99/],
    [(f: Json) => { f.holidays[0].nth = 5; }, /holidays\[0\]\.nth/],
    [(f: Json) => { f.holidays[1].day = 31; }, /holidays\[1\]: is not a day/],
    [(f: Json) => { f.holidays[1].weekday = 1; }, /holidays\[1\]: does not know "weekday"/],
    [(f: Json) => { for (const d of f.deadlines) d.weekend = "keep"; }, /holidays: move no date/],
  ] as const) { const f = us(); change(f); assert.throws(() => readRules(f), why); }
  const chain = chained(); chain.schemes[0].buckets.push({ ...chain.schemes[0].buckets[1], id: "b2", minus: [{ bucket: "b1", share: "50" }] });
  assert.throws(() => readRules(chain), /more than four percentages/);
  assert.throws(() => readRules(invented({ curve: [curve[0], { ...curve[1], plus: "9" }, curve[2]] })), /does not meet the zone before/);
  assert.throws(() => readRules(null), /must be an object/);
});

test("a published file never changes under the same version", () => {
  const published = JSON.parse(readFileSync(new URL("published.json", folder), "utf8")) as Record<string, string>;
  const kept = new URL("kept/", folder), seen: Record<string, string> = {};
  for (const dir of [folder, kept]) for (const name of existsSync(dir) ? readdirSync(dir) : []) {
    if (!/^[A-Z]{2}-/.test(name)) continue;
    const raw = readFileSync(new URL(name, dir)), f = JSON.parse(raw.toString());
    seen[`${f.country}-${f.taxYear}@${f.version}`] = createHash("sha256").update(raw).digest("hex");
  }
  // Changed a rule? Raise the version, move the old file to rules/kept, and add a line to published.json.
  assert.deepEqual(seen, published);
});
test("a year without a file borrows the nearest earlier one", () => {
  const year = (taxYear: number): Rules => ({ ...rulesFor("EG", 2026).rules, taxYear }), have = [year(2026), year(2024)];
  const of = (y: number) => { const f = rulesFor("EG", y, have); return [f.rules.taxYear, f.borrowed]; };
  assert.deepEqual([2023, 2024, 2025, 2026, 2027].map(of), [[2024, true], [2024, false], [2024, true], [2026, false], [2026, true]]);
  assert.throws(() => rulesFor("QQ", 2026), /no country/);
});
test("counts one level for each country, from its newest file", () => {
  const eg = rulesFor("EG", 2026).rules;
  assert.deepEqual(ruleCounts([eg, { ...eg, taxYear: 2025, level: "official" }, { ...eg, country: "FR", level: "official" }]), { official: 1, estimate: 1, basic: COUNTRY_CODES.length - 2 });
  const now = ruleCounts();
  assert.deepEqual(now, { official: 8, estimate: 37, basic: 198 }); // docs/progress.md and docs/status.md give these counts.
  assert.deepEqual(["AE", "GB", "IE", "MT", "NG", "NO", "SG", "ZA"].map((c) => levelOf(c)), Array(8).fill("official"));
  for (const c of ["AT", "AU", "BR", "CA", "CZ", "DE", "EE", "EG", "ES", "FR", "GH", "GR", "ID", "IN", "IT", "KE", "KW", "LK", "MA", "MX", "MY", "NL", "NZ", "OM", "PH", "PK", "PL", "PT", "QA", "RO", "SA", "TN", "TZ", "UA", "UG", "US", "VN"]) assert.equal(levelOf(c), "estimate", c);
  assert.equal(now.official + now.estimate + now.basic, COUNTRY_CODES.length);
});
test("nothing a screen needs imports from node", () => {
  for (const name of ["format", "engine", "answer", "browser"]) assert.doesNotMatch(readFileSync(new URL(`../src/rules/${name}.ts`, import.meta.url), "utf8"), /["']node:/);
});

test("a country with no file has its money and its clock, no date and no figure", () => {
  for (const c of COUNTRY_CODES) {
    const { rules, borrowed } = rulesFor(c, 2026);
    assert.deepEqual([rules.country, rules.currency, borrowed], [c, COUNTRIES[c]!.currency, false], c);
    assert.equal(clockOf(c).timeZone, rules.timeZone, c);
    assert.equal(rules.level, levelOf(c));
    assert.equal((fileOf(rules) as { country: string }).country, c);
    if (rules.level !== "basic") continue;
    assert.equal(rules.timeZone, COUNTRIES[c]!.timeZone, c);
    assert.deepEqual([rules.schemes.length, rules.deadlines.length, rules.sources.length], [0, 0, 0], c);
    assert.deepEqual(figureOf(rules, NO_CHOICE, money(100n, rules.currency), zero(rules.currency)), { worked: null, why: "NO_RULES" }, c);
  }
});
test("a percentage of your own is taken from the profit and rounded once, in 0, 2 and 3 decimals", () => {
  const own = (c: string, receipts: string, expenses: string, bp: bigint) => {
    const { rules } = rulesFor(c, 2026), f = figureOf(rules, { schemeId: null, own: bp }, parseDecimal(receipts, rules.currency), parseDecimal(expenses, rules.currency)).worked!;
    return [toDecimal(f.total), toDecimal(f.yours), toDecimal(f.buckets[0]!.amount)];
  };
  assert.deepEqual(own("JP", "1005", "0", 1000n), ["101", "904", "101"]); // 100.5, half away from zero
  assert.deepEqual(own("FR", "1000.00", "200.00", 2250n), ["180.00", "620.00", "180.00"]);
  assert.deepEqual(own("KW", "1.111", "0", 3333n), ["0.370", "0.741", "0.370"]); // 0.3702963
  assert.deepEqual(own("EG", "100", "150", 5000n), ["0.00", "-50.00", "0.00"]);
});
test("a chosen scheme is used, a scheme the file lost is not, and a closed one gives a reason", () => {
  const { rules } = rulesFor("EG", 2026), at = (id: string, receipts: string) => figureOf(rules, { schemeId: id, own: null }, parseDecimal(receipts, "EGP"), zero("EGP"));
  assert.equal(at("simplified", "100000").worked!.total.minor, 40_000n); // 0.4 percent
  assert.equal(at("gone", "100000").worked!.schemeId, "normal");
  assert.deepEqual(at("simplified", "20000000.01"), { worked: null, why: "CLOSED" });
});
test("a date finds the tax year of its own country", () => {
  assert.deepEqual([rulesOn("GB", "2027-04-05"), rulesOn("GB", "2027-04-06"), rulesOn("BE", "2027-04-05")].map((x) => [x.taxYear, x.borrowed]), [[2026, false], [2027, true], [2027, false]]);
});
test("the list of countries: every one with a currency in use, a clock and a region", () => {
  assert.equal(COUNTRY_CODES.length, 243);
  assert.deepEqual([...COUNTRY_CODES], [...COUNTRY_CODES].sort());
  for (const [c, r] of Object.entries(COUNTRIES)) {
    assert.match(c, /^[A-Z]{2}$/); assert.ok(isCurrency(r.currency), c); assert.ok(["eu-central", "me-central", "us-east"].includes(r.region), c);
    for (const lang of ["en", "ar"]) assert.ok(new Intl.DisplayNames(lang, { type: "region", fallback: "none" }).of(c), `${c} has no name in ${lang}`);
  }
  for (const uninhabited of ["AQ", "BV", "HM", "IO", "GS", "TF", "UM"]) assert.ok(!(uninhabited in COUNTRIES));
  assert.deepEqual([COUNTRIES.BG!.currency, COUNTRIES.CW!.currency, COUNTRIES.ZW!.currency], ["EUR", "XCG", "ZWG"]);
});
