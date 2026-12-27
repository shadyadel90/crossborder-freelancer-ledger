# 0040 The panel sees countries as counts

**Status** accepted, 27 December 2026. Builds on [0017](0017-an-admin-panel-without-a-way-in.md).

## Context

The panel lists its three countries in one table. With all of them it needs a view the team can work from, and it must stay fast.

## Decision

The panel gets a Countries page: for each one the level, the rule version and its age, whether an accountant signed it, how many workspaces, and how many requests wait. It filters by level, by "has people" and by name. It opens on countries that have people or a waiting request.

People and requests can be filtered by country. Counts come from grouped queries with an index and never from reading a ledger. No amount appears, as before.

## Turned down

- **A map.** Pretty, and slower to read than a table.
- **A database for each region first.** No users yet. The region stays on every row, so it can be split later.

## What it costs

The table is long, so the filter does the work.
