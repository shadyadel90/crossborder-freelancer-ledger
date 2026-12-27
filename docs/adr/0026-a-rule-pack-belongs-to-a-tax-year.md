# 0026 A rule pack belongs to a tax year

**Status** accepted, 27 December 2026. Adds to [0005](0005-rule-packs-are-data.md).

## Context

Each country had one pack, used for every year. A new version silently changed last year's figure, and the old one could not be made again. Real rates change every year.

## Decision

A pack is one file for one country and one tax year. It is chosen by the year of the entry. A published file is never edited: a change is a new version, and the old file stays in `rules/kept`. A test holds the SHA-256 of each published file.

A year without a file borrows the nearest earlier one, and the screen says which year the rules are from. When a year moves to a newer version, the person sees the figure before and after, once. Entries never change, so any old figure can be made again from the entry and the kept file.

## Turned down

- **Store each figure.** It could drift from the entries.
- **Freeze a year at its first version.** A wrong rule could never be put right.
- **Packs in the database, edited in the panel.** Nobody has decided who may change a rule. Git already shows who did.

## What it costs

Every country needs a new file every year. That is a running cost and not code.
