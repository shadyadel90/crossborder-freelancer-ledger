# 0010 An email finds its workspace by its hash

**Status** accepted, 23 December 2026. Adds to [0002](0002-row-security-in-postgresql.md).

## Context

Row security needs a tenant, a region and a country before it shows anything. A person signing in has only an email. The first version asked them for a tenant number, which nobody would keep.

## Decision

A table, `logins`, holds the SHA-256 of the email and the workspace it belongs to. A second policy on that table shows one row: the one whose hash the caller has put in its setting. Everything after that runs inside the workspace, as before. One email has one account, and one account has one country.

## Turned down

- **A database function that skips row security.** One mistake in it would open every tenant.
- **The country on the sign-in form.** It helps us and not the person, and two countries could then hold the same email.
- **Emails in plain text in the shared table.** With regions apart, that table would be the one place holding every customer.

## What it costs

A hash of an email can be tested by someone who already has the email. With separate regional databases this table has to be shared or copied between them. A freelancer who moves country needs a second email until accounts can hold two workspaces.
