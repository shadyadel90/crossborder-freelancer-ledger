# 0001 Money is a whole number of the smallest unit

**Status** accepted, 23 December 2026.

## Context

Amounts arrive in currencies with zero, two and three decimals. They are converted, added over a year and split into parts that must equal the total. One lost unit is a bug a person can see.

## Decision

Amounts are `bigint` counts of the smallest unit, with the decimals ISO 4217 gives each currency. JSON carries decimal strings. A conversion rounds once, at the end, half away from zero. Parts are split with the largest remainder method.

## Turned down

- **Floating point.** 0.1 + 0.2 is not 0.3, and the error grows over a year of entries.
- **A decimal library.** It would work. It adds a dependency and a second number type for what a few functions on `bigint` do.
- **Rounding every part on its own.** The parts would sometimes miss the total by a unit.

## What it costs

Code cannot mix amounts with ordinary numbers, which is a nuisance and also the point. `JSON.stringify` fails on a `bigint`, so the server turns amounts into strings itself.
