# 0032 More shapes of law, still as data

**Status** accepted, 27 December 2026. Adds to [0005](0005-rule-packs-are-data.md).

## Context

The engine knew one shape: bands on the year's profit. Real laws tax turnover (Egypt's law 6 of 2025), a share of profit (US self-employment tax), profit after another tax, or by a formula (Germany). In Egypt a high income loses the lower bands.

## Decision

A bucket stays data. It may now say:

| Field | Meaning |
|---|---|
| `base` | `profit` or `receipts`. Since 28 December 2026 also `bucket`, for a tax on a tax, with the earlier bucket named in `of` |
| `share` | The part of the base that counts, in percent |
| `deduct` | A fixed amount taken off first |
| `minus` | A share of an earlier bucket taken off first |
| `tables` | Bands, chosen by the size of the taxable amount |
| `curve` | Zones of a quadratic formula, for a country whose law is written that way |
| `atMostShare` | The bands never take more than this percent of the taxable amount. Added on 28 December 2026 for the German solidarity surcharge |
| `atMostAbove` | The tax is never more than what the taxable amount is above this limit. Added on 29 December 2026 for the rebate of India |
| `credit`, `minimum`, `maximum` | Fixed yearly amounts after the bands |
| `creditOf` | A share of an earlier bucket taken off the tax itself. Added on 29 December 2026 for the pension credit of Canada |
| `minimumWith` | One minimum over this bucket and earlier ones. Added on 29 December 2026 for Ireland, where one insurance changes its rate during the year |
| `add`, in a table | A fixed yearly amount on top of the bands, due as soon as there are receipts. Added on 29 December 2026 for Poland and Spain, where social insurance is an amount and not a rate |
| `aside` | The bucket is worked out for the ones after it, and is neither paid nor shown. Added on 29 December 2026 for credits that shrink with income, in the Netherlands, Italy, France and Brazil |
| `receiptsOver` | The bucket starts only above this turnover |
| `profitFrom` | The bucket starts only at this profit. Added on 29 December 2026 for the same Irish insurance |

A pack may hold more than one **scheme**, such as Egypt's normal and simplified system. The person chooses, and the choice is kept with its date. The app never chooses.

All steps are exact whole numbers. The total is rounded once and then split over the buckets, as before. A rule that does not fit these fields is not forced in: it goes on the list of what is not counted, or the country drops a level.

## Turned down

- **Code for each country.** Hard for an accountant to read, and easy to get different in each country.
- **A general formula language.** Powerful, and nobody could check a pack by looking at it.

## What it costs

A bigger validator. Family status, regions and most deductions stay outside the figure.
