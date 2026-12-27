# 0030 A country earns its level

**Status** accepted, 27 December 2026.

## Context

The owner wants every country, each by its own law. Nobody can check two hundred tax laws at the same depth, and a wrong rate shown as fact can cost somebody money.

## Decision

Every country can be chosen. Each one shows one of three levels, worked out by a check and not typed by hand:

| Level | On screen | What it takes |
|---|---|---|
| `official` | From official sources, read on a date | Every rate, band and threshold in the figure is cited to a page of the tax authority, the social insurance body, a ministry or the law itself |
| `estimate` | General estimate | A figure can be worked out, but at least one part rests on another named publisher, on an earlier year, or leaves out a part most freelancers pay |
| `basic` | Currency and dates only | No figure. The person can give a percentage of their own ([0033](0033-a-percentage-of-your-own.md)) |

What a figure leaves out is listed beside it at every level. The counts for each level are made by a script from the files, and the README and the panel show that count and no other.

**Reviewed** is a fourth word and not a level. It appears only when a named, licensed accountant has signed one version of one pack ([0037](0037-ask-an-accountant.md)). No pack has it today.

## Turned down

- **Only the countries we can do well.** The owner asked for all of them, and currency and dates are useful on their own.
- **A headline rate for the rest.** The top rate is not what a freelancer pays. It would look like a figure and be a guess.
- **An outside calculation service.** The owner wants our own engine. The one that was read forbids keeping its data for more than a day, and does not speak of the self-employed.

## What it costs

Some countries stay without a figure for a long time, and the app says so.
