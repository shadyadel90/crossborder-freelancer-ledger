# 0028 The server does not hold the owner login

**Status** accepted, 29 December 2026. Changes who sets the passwords in [0020](0020-one-image-and-a-log-without-people.md).

## Context

The server works as four narrow roles, and row security holds each of them. It also kept a connection as the owner of the tables, to bring them up to date when it started. No row rule stops the owner, so a hole in the server would have opened every workspace.

## Decision

`npm run db:prepare` makes the database, brings the tables up to date, sets the passwords of the roles and ends. Only it, and commands such as adding an admin, get `LEDGER_OWNER_URL`.

The server gets `LEDGER_DATABASE_URL`, an address without a login. It does not start when it is given the owner's login, or when a migration has not run. `npm run api` and Docker Compose run both steps in order.

## Turned down

- **Close the owner's connection after the start.** The login would stay in the environment.
- **Only warn when the server holds the login.** Nobody reads a warning from a server that works.

## What it costs

A host needs one more step before each new version. The server still holds the secret of its own four roles.
