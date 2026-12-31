# 0035 Exchange rates from two public sources

**Status** accepted, 27 December 2026. Adds to [0004](0004-rates-are-kept-and-entries-never-change.md).

## Context

A person types each rate today. With every currency that is a lot of typing. Paid services limit storing, and an entry must keep its rate for ever.

## Decision

The server fetches two official sources that need no key: the European Central Bank's daily reference rates, and the US Treasury's reporting rates, which are for the end of a quarter and cover most currencies. It keeps each published figure with its day and source.

The app offers a rate for the day of the entry and says where it is from and from which day. The person accepts it or types the one their bank gave. A pair without a direct rate goes through the one currency both rates share, and says so. A quarterly rate is marked as quarterly.

Nothing is offered when the newest rate before the day is too old: 7 days for the daily source, 100 for the quarterly one. The person types it, as today.

With `LEDGER_RATES=off`, and in every test, no outside address is called.

## Turned down

- **Use the rate without asking.** Which rate a tax authority accepts differs, and the person answers for it.
- **A paid service.** Needs an account, and most forbid keeping the rate.

## What it costs

For a currency only the Treasury has, the rate can be weeks old. The screen says so.

## Note, 31 December 2026

Built on the server, the web, Android and the iPhone. Three things the text above leaves open:

- The Treasury can change a rate inside a quarter, with a day of its own. That day counts, and the newest figure on or before the day of the entry is offered. When two currencies have different days, the older one is shown.
- A figure that a source puts right later is kept as a new row. Entries keep the rate they have.
- No offer when a name of the Treasury can mean two currencies, or when the rate has fewer than four digits that count within ten decimals.
