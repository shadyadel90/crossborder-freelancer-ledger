# 0005 Tax rules are data, and the demo rates are not official

**Status** accepted, 23 December 2026.

## Context

Three countries differ in tax year, parts, bands and dates. Rates change every year, and publishing a wrong one as fact could cost somebody money.

## Decision

A rule pack is a versioned data file: bands, dates, sources and a list of what is not confirmed. A pack without the disclaimer, or with a date that has no source, does not load. The rates in the demo are illustrations and marked so on screen. Dates come from pages of the tax authorities.

## Turned down

- **Official rates in the demo.** They would look like advice, and nobody qualified has checked them.
- **A share of each payment.** Bands make each payment's share depend on what came before it, so a flat share is wrong from the first band on.
- **Rules written as code for each country.** Harder to review for an accountant, and easy to get different in each country.

## What it costs

The demo cannot tell anybody what they owe. A real pack needs an accountant in that country.
