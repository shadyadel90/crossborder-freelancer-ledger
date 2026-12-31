# Runbook

Nothing is deployed. This covers a local machine and what an operator would need to know first.

## Start and stop

| Task | Command |
|---|---|
| Install | `npm ci` |
| Demo page | `npm run demo:build && npm run demo`, then open http://127.0.0.1:4173 |
| Database | `npm run db:local`. Listens on 127.0.0.1:54329 only |
| Tables | `npm run db:prepare`, before the server and after every update. Makes `ledger_local`, or `LEDGER_DATABASE`, and brings its tables up to date as the owner, from `LEDGER_OWNER_URL` |
| Server | `npm run api`. Does the line above, then starts. Listens on 127.0.0.1:8787, or `PORT` |
| Use a real model | Copy `.env.example` to `.env`, fill in key, model and price, then `npm run db:prepare && node --env-file=.env apps/api/src/main.ts` |
| Sample people | `npm run seed:demo`, once. Prints who can sign in and how. In containers: `docker compose run --rm prepare node apps/api/src/seed-demo.ts` |
| Add the first admin | `npm run admin:add -- name@example.test "Their name"`. Prints a first password once. They sign in on http://127.0.0.1:8787/admin |
| Delete what has passed its date | The server does it when it starts and once a day. By hand: `npm run clean`, with the same `LEDGER_STORAGE` as the server. Pages whose folder is not there are left and counted as `missing` |
| Prepare reminders by email | Start the server with `LEDGER_REMINDERS=1`. Off without it. Once an hour, and nothing is sent, see below |
| Exchange rates | The server asks the European Central Bank and the US Treasury once a day by itself. `LEDGER_RATES=off` stops that, see below |
| Check every history | `npm run audit:verify`, with a database name after `--` if it is not `ledger_local` |
| Everything in containers | `docker compose up --build`, then http://127.0.0.1:8787. `docker compose down` stops it and keeps the data, `down --volumes` deletes it |
| Is it alive, can it work | `GET /healthz` and `GET /readyz`. The second names the part that fails |
| Stop the server | Ctrl-C. The data stays |
| Start with nothing | Stop the server, then `dropdb -h 127.0.0.1 -p 54329 -U ledger_owner ledger_local` and delete `.storage` |
| Stop the database | `/usr/lib/postgresql/16/bin/pg_ctl -D .pgdata stop`, with the path of your PostgreSQL. As root: `su postgres -s /bin/sh -c '/usr/lib/postgresql/16/bin/pg_ctl -D /tmp/ledger-pgdata stop'` |

**On a real host** the two are apart. Give `LEDGER_OWNER_URL` and `LEDGER_DB_SECRET` to `npm run db:prepare` alone, and run it once before each new version. Give the server `LEDGER_DATABASE_URL`, an address without a login, and the same `LEDGER_DB_SECRET`. It does not start while it holds `LEDGER_OWNER_URL`. Why: [ADR 0028](adr/0028-the-server-does-not-hold-the-owner-login.md).

## When something fails

| You see | Why | Do |
|---|---|---|
| `ECONNREFUSED 127.0.0.1:54329` | The database is not running | `npm run db:local` |
| `The database ... cannot be used` | Its tables are behind, or its address or secret is wrong | Read the reason in the line. For tables, `npm run db:prepare` |
| `not started` in the log | The server was given `LEDGER_OWNER_URL` | Take it away and set `LEDGER_DATABASE_URL` |
| `Unknown file extension ".ts"` | Node is older than 22.18 | Update Node |
| A provider does not start and asks for a price | Calls without a price cannot be metered | Set `..._PRICE_MICRO_USD` from the provider's price page |
| Every extraction comes back empty | All providers failed, or the circuit is open | Read the trace in the reply. The circuit tries again by itself |
| A failed `quota` step in the trace, "the daily limit is reached" | The workspace used its calls or its budget for the day, or the estimated cost of this page would pass what is left | Wait for the next day (UTC), or pass higher `limits` to `buildServer` in `apps/api/src/main.ts` on purpose |
| 404 "No such confirmation" from the server, or `NOT_CONFIRMED` and `HUMAN_REQUIRED` from the engine or the database | Something tried to lock without a person's confirmation | Working as intended. Look at the caller |
| `DUPLICATE` on an upload | The same bytes are already in this workspace | Working as intended |
| Sign-in answers `WAIT` | Too many wrong tries for this email or from this address | Wait. To let one person in at once, delete their rows from `sign_in_attempts` |
| Sign-in answers that it is busy | The password hashing queue is full | Expected under a flood. If it stays, look for an attack before raising the limit |
| `demo:build` stops at an image | Poppler, ImageMagick or Tesseract is missing | Install them, with English and Arabic data for Tesseract |

## Releases

A merge to `main` files a release by itself, once every check has passed: https://github.com/shadyadel90/crossborder-freelancer-ledger/releases. To go back, run an older one: unpack `keepside-source.tar.gz` and start that. The tables only move forward, so an older server may refuse a newer database. Copy the database before you update.

`.github/scan-secrets.sh` searches every commit for keys, here as well as on GitHub.

## Put the demo online

**Not done.** It needs an account that only the owner can open. The page is one file with invented data, no server and no way to send anything. Anyone with the address can open it. The repository stays private.

| Host | Once | Then | Cost |
|---|---|---|---|
| Cloudflare Pages | `npx wrangler@4 login` | `npm run demo:deploy:cloudflare` | Free plan |
| Vercel | `npx vercel@latest login` | `npm run demo:deploy:vercel` | Free for personal, non-commercial use |
| GitHub Pages | Settings, Pages, Source: GitHub Actions | Actions, "Demo page on GitHub Pages", Run workflow | A private repository needs a paid plan for this |

The first two build here and send the finished folder, because their own machines have no Tesseract. Check the limits of the plan on the host's own page first. The headers allow no network, no frames and no search engines.

To take it down, delete the project at the host.

The server and the database need more: a host for containers, PostgreSQL 16 with a role that can pass row security, HTTPS, backups, and an answer to every line of the list at the end of this page.

Set these before anyone else can reach it, in the shell or in `.env` next to `docker-compose.yml`:

| Setting | Why |
|---|---|
| `LEDGER_HTTPS=1` | Cookies travel over HTTPS only, and browsers are told to stay on it |
| `LEDGER_PROXY` | The address of your proxy, so that limits count the caller and not the proxy |
| `LEDGER_OWNER_PASSWORD`, `LEDGER_DB_SECRET` | Your own. With either line above set, nothing starts on the printed ones |

A database that already exists keeps its old owner password. Change it there first, with `ALTER ROLE ledger_owner PASSWORD`. Everyone signs in once more after `LEDGER_HTTPS` is switched on.

## Reading the log

The server writes one JSON object to a line. Each reply carries `x-trace-id`, and every line of that request has the same `trace_id`. A `traceparent` header from another service is carried on.

| `event` | When | Worth knowing |
|---|---|---|
| `started`, `stopping`, `cleaned` | Around a run | The readers in use, what the daily run deleted |
| `reminders` | Once an hour, with `LEDGER_REMINDERS=1` | Counts only: added, staged, again, failed, dropped |
| `rates` | When a source was asked | `source`, `added`, `skipped` (currencies we do not know), and `failed` with a reason. Never what the source sent |
| `request` | Each request, except a health check that passed | The pattern of the route, never the address, with status and milliseconds |
| `request` with `from` or `account` | A try to sign in, or a 401, 403 or 429 | `code` is why it was refused. `from` stands for the address and `account` for the email: the same letters mean the same one. They change when the server starts again, so they cannot be followed longer or worked back. `user` is the id of the person or staff member, when there is one |
| `page.read` | A page was read | Which reader, attempts, cost in micro-USD |
| `failed` | An unexpected error | Name, message and the first three places in the code |

Find one request: `npm run -s api | grep 0af7651916cd43dd8448eb211c80319c`

Emails, tokens, keys, codes, account numbers and long numbers are taken out of every line. Names cannot be recognised, so the code never passes one.

## A request for an accountant

Open `/admin`, Countries, Requests. The longest wait is first. You see the country, the tax year and the question, and not who asked.

1. Find someone licensed in that country. First check with a lawyer what that country allows, because in some of them only certain people may give tax advice, or be recommended for it.
2. Look the licence up at whoever issued it, yourself. Then add the person under Accountants, with the day you looked. Your name is kept as the one who checked, and the owner sees it.
3. Suggest them on the request. Only an admin can, and only for the same country.
4. The owner sees the name, the licence and your check, and decides. A no opens the request again, and that person is not suggested twice.
5. A yes makes a code that works once, for a week. The owner sees it and passes it on, to the accountant or to you. The app sends nothing. Never ask for a password.

One email leads to one workspace, so an accountant needs another email for each freelancer.

**A signature.** When an accountant has read a rule file and signed it outside the app, record the day under Accountants. It counts for that country, year, version and exact file. A new version starts without one. Never record one for a file they have not read.

**Someone to stop trusting.** Press "Stop suggesting". Open offers go back, and their signatures no longer show. If an owner let them in already, only the owner can end that.

A licence that starts with `SAMPLE-` marks an invented person on every screen.

## Exchange rates

The server calls `www.ecb.europa.eu` and `api.fiscaldata.treasury.gov`, over https and with no key. A firewall has to let it reach both. It sends nothing about anyone. The first time it asks for the past as well.

A source is asked once a day, after 16:00 UTC, by one server at a time. After a failure the next try is six hours later, also when the server starts again. To try at once, as the owner: `UPDATE rate_reads SET next_at = now();` and wait up to an hour, or start the server again. A `failed` that stays means that a source changed its format: people then type their rates, as before, and the old ones age out by themselves. The panel shows the newest day of each source under Countries.

With `LEDGER_RATES=off` nobody is asked. What is stored already is still offered while it is new enough. Any other word than `on` or `off` stops the start.

## Reminders by email

`LEDGER_REMINDERS=1` prepares them and **sends nothing**. `LEDGER_MAIL` takes only `staged`, which is also what it is without a value. Any other word in either stops the start and says why. The panel shows how many are prepared, waiting and failed, under Numbers.

A row in `outbox` has no address and no text. Each message has three tries at most, 50 minutes and then about four hours apart. A server that stops right after a message left can send that one again, so twice is possible and without end is not.

To send for real, the owner has to give:

1. An account at a mail service, and its key as a setting of the server, never in the repository.
2. A domain to send from, with the SPF, DKIM and DMARC records that the service asks for.
3. The address that messages come from, and one that someone reads.
4. The public address of the site, for a link that switches email off without signing in.

Then someone writes one adapter for `Mailer` in `packages/notify/src/mail.ts`. Nothing proves yet who owns an email, and that has to come first, or a stranger could be written to. What was staged before is not sent later.

## A wrong tax rule

1. Do not edit the pack in use. Copy it with a new version, correct it and add its source.
2. Add a test worked out by hand for the case that was wrong.
3. Locked entries stay as they are. The set-aside is worked out from them again with the new pack.
4. Tell the people who saw the wrong figure. There is no feature for this yet.

## A history that does not fit

`npm run audit:verify` names the workspace and the first event that does not fit. Something changed the table outside the app.

1. Stop the server and copy the database before anything else touches it.
2. Compare from that event on with the newest backup. No backup exists yet, see the end of this page.
3. Do not repair the chain. A new hash over a changed event hides what happened.

## A key that leaked

Keys are read from the environment and tests check that they never reach a trace. If one leaks anyway, revoke it at the provider first and replace it in `.env` second. There is nothing in the repository to clean, because `.env` is ignored.

## Before any real use

Not one of these exists: separate databases for each region, backups and a tested restore, a way to prove who owns an email, someone who is told when `/readyz` fails, a checked rule pack, and a way to send email.
