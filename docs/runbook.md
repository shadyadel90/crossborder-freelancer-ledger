# Runbook

Nothing is deployed. This covers a local machine and what an operator would need to know first.

## Start and stop

| Task | Command |
|---|---|
| Install | `npm ci` |
| Demo page | `npm run demo:build && npm run demo`, then open http://127.0.0.1:4173 |
| Database | `npm run db:local`. Listens on 127.0.0.1:54329 only |
| Server | `npm run api`. Makes a throwaway database and prints three synthetic accounts. Listens on 127.0.0.1:8787, or `PORT` |
| Use a real model | Copy `.env.example` to `.env`, fill in key, model and price, then `node --env-file=.env apps/api/src/main.ts` |
| Stop the server | Ctrl-C. It drops its database |
| Stop the database | `/usr/lib/postgresql/16/bin/pg_ctl -D .pgdata stop`, with the path of your PostgreSQL. As root: `su postgres -s /bin/sh -c '/usr/lib/postgresql/16/bin/pg_ctl -D /tmp/ledger-pgdata stop'` |

## When something fails

| You see | Why | Do |
|---|---|---|
| `ECONNREFUSED 127.0.0.1:54329` | The database is not running | `npm run db:local` |
| `Unknown file extension ".ts"` | Node is older than 22.18 | Update Node |
| A provider does not start and asks for a price | Calls without a price cannot be metered | Set `..._PRICE_MICRO_USD` from the provider's price page |
| Every extraction comes back empty | All providers failed, or the circuit is open | Read the trace in the reply. The circuit tries again by itself |
| A failed `quota` step in the trace, "the daily limit is reached" | The workspace used its calls or its budget for the day | Wait for the next day (UTC), or pass higher `limits` to `buildServer` in `apps/api/src/main.ts` on purpose |
| 404 "No such confirmation" from the server, or `NOT_CONFIRMED` and `HUMAN_REQUIRED` from the engine or the database | Something tried to lock without a person's confirmation | Working as intended. Look at the caller |
| `DUPLICATE` on an upload | The same bytes are already in this workspace | Working as intended |
| Sign-in answers that it is busy | The password hashing queue is full | Expected under a flood. If it stays, look for an attack before raising the limit |
| `demo:build` stops at an image | Poppler, ImageMagick or Tesseract is missing | Install them, with English and Arabic data for Tesseract |

## A wrong tax rule

1. Do not edit the pack in use. Copy it with a new version, correct it and add its source.
2. Add a test worked out by hand for the case that was wrong.
3. Locked entries stay as they are. The set-aside is worked out from them again with the new pack.
4. Tell the people who saw the wrong figure. There is no feature for this yet.

## A key that leaked

Keys are read from the environment and tests check that they never reach a trace. If one leaks anyway, revoke it at the provider first and replace it in `.env` second. There is nothing in the repository to clean, because `.env` is ignored.

## Before any real use

Not one of these exists: separate databases for each region, backups and a tested restore, sign-up with password reset, a limit on sign-in attempts, monitoring, a checked rule pack, and a real reminder channel.
