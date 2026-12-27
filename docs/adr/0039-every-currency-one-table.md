# 0039 Every currency, one table

**Status** accepted, 27 December 2026. Adds to [0001](0001-money-as-whole-numbers.md).

## Context

Eleven currencies were written out in the code and again in the database. Every country needs its own, and money moves in any of them.

## Decision

One file lists every currency in use with its number of decimals, by ISO 4217. The code reads it, and the migration is made from it. A test compares the two. Codes for metals, funds and tests are left out.

A country has one home currency. An entry can be in any currency. Lists put the person's own currencies first, then the rest by name.

## Turned down

- **Ask the system for decimals.** Browsers and Node do not always agree, and money must not depend on that.

## What it costs

The list needs a look when a country changes its money.
