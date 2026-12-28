# 0016 The history of a workspace is a chain of hashes

**Status** accepted, 23 December 2026. Follows [0002](0002-row-security-in-postgresql.md) and [0004](0004-rates-are-kept-and-entries-never-change.md).

## Context

The audit log could not be edited through the app, because its role has no right to and a trigger refuses. Someone with full rights over the database can switch the trigger off, and nothing would show it afterwards. The log also missed rates, people, pages and the version of the tax rules.

## Decision

Each event stores a SHA-256 over itself and over the hash of the event before it, one chain for each workspace. A trigger adds the link, so no code can skip it, and it refuses an event that names someone other than the person acting. Steps that arrive together wait for each other inside one workspace.

These steps leave an event: fields confirmed, with what the person changed as was and is; a rate kept, and whether a reason was given; an entry locked, corrected, checked or asked about; a page added or deleted; a person invited, joined or left; a password or a recovery code changed; and the first use of each version of the tax rules.

An event holds ids, states, dates and figures. Names, emails and free text stay out, because the table can never be cleaned. The screen looks names up when it is opened, so a person who leaves disappears from it and the chain still fits.

`npm run audit:verify` walks every chain in a database. The web app has the same check for one workspace.

## Turned down

- **One chain for the whole database.** Every freelancer would then wait for every other one, and checking your own history would need everyone's.
- **An outside timestamp or a signed log service.** It would catch more, and it is a paid service with an account.

## What it costs

The chain cannot see events cut off its end, and someone with full rights could compute the whole chain again. Both show only against a copy of the last hash kept elsewhere. The screen shows that hash and says so, and nothing here stores it for the user. Locking in one workspace happens one step at a time.
