# 0019 Pages go when their time is up

**Status** accepted, 23 December 2026.

## Context

Every upload got a date to be deleted on, and nothing deleted it. A statement holds names, addresses and account numbers that the ledger does not need once its lines are locked.

## Decision

The server cleans when it starts and once a day. A page past its date loses the file, the text read from it and the traces. Its row, its readings and its entries stay, because the ledger points to them. The history of the workspace says when it happened.

The date is six years after the end of the year the page arrived in. That is a setting of this product and not legal advice.

A database role of its own does the cleaning. Row security shows it only pages that are past their date, and the function that marks them checks the date again, so a mistake in the program cannot delete a page early.

Files go first and the row is marked second. A run that stops in between is finished by the next one.

The same run removes sessions and invitations that ended, old counts of failed sign-ins, and files left in quarantine for more than a day.

## Turned down

- **Rules in the storage service.** Every large one can expire files by itself. The product would then not know which pages are gone, and nothing is deployed yet to set it on.
- **Deleting pages when an account is closed.** The records a tax office may ask for would go with one click. They stay closed to everyone until their date.

## What it costs

A reading holds the lines that were proposed, with descriptions, and it stays. If the server is killed between moving a file and storing its row, a file remains that no row leads to. Several servers at once would each clean, which is safe and wasteful.
