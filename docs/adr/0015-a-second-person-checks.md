# 0015 A second person checks, and a second rate says why

**Status** accepted, 23 December 2026. Follows [0004](0004-rates-are-kept-and-entries-never-change.md).

## Context

A freelancer reads, confirms and locks alone. An accountant who wants to look had no way in, and nothing showed which entries someone else had looked at. Two banks also give two rates for the same day. The ledger kept both and did not say why.

## Decision

The owner makes a code and passes it on. Whoever has it joins that one workspace with the role that can only read. The code works once, for a week, and only its hash is stored.

An accountant marks an entry as checked or asks a question about it. Both are new rows that are never edited, and the newest one counts. The database refuses a check from the person who locked the entry.

A rate that differs from the newest one kept for the same currency and day needs a short reason, and the reason stays with the entry. Writing the same rate with another zero is not a difference. The database asks, so two devices at once cannot get around it.

The owner can end the access at any time. The accountant's name goes and their checks stay.

## Turned down

- **Blocking an entry until it is checked.** Most freelancers have no accountant during the year, and the set-aside would then be wrong for everyone.
- **Letting the accountant correct entries.** Then the same person could change an entry and check it.
- **Sending the invitation by email.** This product sends nothing yet.

## What it costs

A code can be passed to the wrong person. It then shows in the list of people, where the owner can end it. One person cannot be the accountant of two freelancers with the same email, because an email leads to one workspace.
