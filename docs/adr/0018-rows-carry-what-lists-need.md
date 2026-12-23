# 0018 Rows carry what the lists need

**Status** accepted, 23 December 2026. The numbers are in [performance](../performance.md).

## Context

The tables held each fact once. An entry pointed to its confirmation for the date, and a page to its readings for how much was left to do. With 15,000 entries the overview took more than a second.

## Decision

An entry has a copy of the date, direction, amount and currency that were confirmed. A page has the id of its newest reading and two counts. Only triggers write these columns: the server's role has no right to the counts, and whatever it sends for the copies is replaced.

Copies usually go stale. These cannot, because confirmations, entries and readings are never changed after they are written. The counts change under the same lock that already guards a page.

## Turned down

- **A materialized view or a table of totals per month.** Fast to read, but wrong until it is refreshed, on the one screen where a person looks to see that their entry arrived.
- **More indexes alone.** The sort needs the date and the entry's own time in one index, and they were in two tables.

## What it costs

A migration that fills old rows once, about 40 bytes for each entry, and one more thing to know when a table changes.
