# 0004 Each entry keeps its rate, and entries never change

**Status** accepted, 23 December 2026.

## Context

A home amount depends on the rate of a day. If rates are looked up again later, last year's totals move. If entries can be edited, nobody can say what was known when.

## Decision

A rate is copied into every entry with its digits, source, date and time of storage. Locked entries cannot be updated or deleted. A correction is a new entry that points at the old one. In the demo it keeps the first rate. The server takes the rate it is given, because a correction may change the currency or the day, and does not yet ask why the rate differs. Each entry can be corrected once, so a chain has one newest version.

## Turned down

- **Convert when a report is opened.** Totals would change without anyone doing anything.
- **Edit in place with a change log.** The log is a second story that can disagree with the first.

## What it costs

The table only grows, and every total has to skip corrected entries. A test and a view cover that.
