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
| `credit`, `minimum`, `maximum` | Fixed yearly amounts after the bands |
| `receiptsOver` | The bucket starts only above this turnover |

A pack may hold more than one **scheme**, such as Egypt's normal and simplified system. The person chooses, and the choice is kept with its date. The app never chooses.

All steps are exact whole numbers. The total is rounded once and then split over the buckets, as before. A rule that does not fit these fields is not forced in: it goes on the list of what is not counted, or the country drops a level.

## Turned down

- **Code for each country.** Hard for an accountant to read, and easy to get different in each country.
- **A general formula language.** Powerful, and nobody could check a pack by looking at it.

## What it costs

A bigger validator. Family status, regions and most deductions stay outside the figure.
