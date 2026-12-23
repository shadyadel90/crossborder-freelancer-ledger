# 0012 Confirming and locking are one transaction

**Status** accepted, 23 December 2026. Refines [0003](0003-a-model-only-proposes.md).

## Context

The first server had four calls for one line: confirm, store a rate, lock, and one more for a correction. A phone that lost its network between two of them left a confirmation that no screen showed and nobody could finish. Reading a page twice also gave two sets of the same lines, and both could be locked.

## Decision

One call takes the five fields the person checked, and the rate when one is needed. It stores the confirmation, the rate and the entry, or nothing. The screens still show two steps: confirm, see what it would do, then lock. The first step is checked on the server by `POST /v1/preview` and stores nothing.

A page is closed to new readings once one of its lines is locked, and only its newest reading can be used. The database holds both rules, with a lock on the page, because a second device can read while the first one locks.

## Turned down

- **Keeping the four calls and cleaning up later.** Confirmations are never deleted, so there is nothing to clean with.
- **Locking what the reader proposed, by its number alone.** Then nobody would have had to look at the fields.

## What it costs

A confirmed line that is not locked is lost when the screen is closed. A misread page with one good line cannot be read again after that line is locked. The rest can be corrected in place or typed in.
