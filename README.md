# Keepside

Keepside is a ledger for freelancers paid in one currency and taxed in another. It reads messy statements and receipts, waits for a person to confirm every field, keeps the exchange rate used for each entry, and works out how much to set aside. Demo rule packs cover Egypt, the UK and the US.

> Estimates only. NOT licensed tax, legal, or accounting advice. Verify every rule pack with a licensed accountant in your jurisdiction.

Everything here is synthetic: people, companies, banks, amounts and exchange rates. The tax rates are illustrations and deliberately not the official ones. The repository and its packages keep the working name, `crossborder-freelancer-ledger`. This is a portfolio project. It has never been deployed and has no users.

## Run it

You need Node 22.18 or later. The database tests need PostgreSQL 16 on the machine. The evals need `tesseract` with English and Arabic, and building the demo also needs `pdftoppm` and ImageMagick.

```sh
npm ci
npm start             # database, server and web app on http://127.0.0.1:8787
npm test              # engine, gateway, uploads, reminders, wording, demo state
npm run demo:build && npm run demo    # http://127.0.0.1:4173
npm run demo:walk     # every screen in three countries, Linux only
npm run demo:audit    # contrast, sizes and labels, Linux only
npm run test:e2e      # the web app in a browser, with server and database, Linux only
npm run evals         # writes evals/reports/

npm run db:local      # a throwaway PostgreSQL on port 54329
npm run test:db       # row security and API tests
npm run api           # local server on a database that stays
```

### Sample data

`npm run seed:demo` fills the local database with three invented freelancers, an accountant for each and a team of two. It prints their addresses and the one password they share. Then `npm start` and sign in.

| Country | Freelancer | Accountant | What is there |
|---|---|---|---|
| Egypt | Nour, in Arabic | Hala | Dollars and euros turned into Egyptian pounds. An Arabic statement, a receipt whose date could not be read, a page with dates that can be read two ways |
| UK | Robin | Morgan | Pounds, dollars and euros. A receipt too blurred to read, a statement with an order hidden in it |
| US | Casey | Avery | Euros, pounds, yen and Kuwaiti dinars beside dollars. A page with no currency, a receipt with an order hidden in it |

About 40 entries are locked, and 13 lines wait for a person. One amount was corrected, and each accountant has checked two entries and asked about one. The data goes in through the same routes that people use, so the history and the rules are real.

No key is needed. To use real models, copy `.env.example` to `.env`, fill it in, and start commands with `node --env-file=.env`.

## What was measured

Measured on 23 December 2026, on one Linux machine. Run the commands above to repeat them.

| What | Result | Measured on |
|---|---|---|
| Unit tests | 100 of 100 pass | Node 22 |
| Database and API tests | 77 of 77 pass | PostgreSQL 16, a real server, through two unprivileged roles |
| Safety rules in the evals | 11 of 11 hold | The gateway, with test doubles that misbehave on purpose |
| Blind documents read fully right | 7 of 14 | **The offline mock, not a language model** |
| Development documents read fully right | 16 of 17 | **The offline mock, not a language model** |
| Web app, end to end | 9 of 9 pass, with no axe-core violation on 20 screens and states in two languages | Headless Chromium on a computer and a phone size |
| Demo walk-through | Passes for all three countries | Headless Chromium |

The offline mock is a small rule-based program behind the same interface as a real model. Its scores say nothing about how a model would do. The blind documents were written by a separate AI agent that was told not to open the reader's code, and the reader was not changed to fit them. Two later changes were prompted by development documents: Arabic text order in PDFs, and how a description is chosen. The blind score was the same before and after.

## What is real, and what is not

| Part | State |
|---|---|
| Money, FX, set-aside, calendar, ledger rules | Built and tested |
| PostgreSQL schema, row security, person-only locking | Built and tested on a real PostgreSQL |
| Web app: sign-up to locked entry, corrections, CSV, recovery | Built and tested in a browser. Runs locally only |
| HTTP API | Built and tested. Runs locally only |
| Accounts: sign-up, sign-in with a limit on tries, recovery code | Built and tested. **No email is sent or checked**, so nothing proves who owns an address |
| Gateway: schema check, one repair, failover, limits, cost | Built and tested |
| Two real-provider adapters | Built, tested against fake HTTP replies. **Never called live** |
| Costs shown | **Simulated**, from invented prices |
| Reminder sending | Logic built and tested. **The channels are test doubles**, nothing is sent |
| Text-message code limits | Logic built and tested. **No SMS provider, no code sign-in** |
| Regions | One database with a region on every row, and a region in every storage path. **Separate regional deployments are a design, not built** |
| iPhone app: sign-up, pages, locking, ledger, set-aside, dates, accountant | The logic is built and tested with Swift 6 on Linux. **The screens are written and have never been compiled**, because that needs a Mac |
| StoreKit | **Stub.** No product, no price, no billing |
| Accountant access, checks and questions | Built and tested |
| Audit history, chained by hash | Built and tested. It cannot see events cut off its end without a copy of the last hash |
| Admin panel | Built and tested. **No second factor yet** |
| Exchange rates | **Samples**, marked as such on every entry |
| Tax rates | **Illustrative**, not official |

## Where things are

```
packages/domain   Money, FX, rule packs, set-aside, calendar, ledger. No imports from outside itself.
packages/ai       Gateway, schema, instruction scan, provider adapters, offline mock.
packages/db       Migrations, row security, scoped transactions.
packages/files    Upload checks, text extraction, region paths.
packages/notify   Reminder failover, spending cap, code limits.
packages/i18n     English and right-to-left Arabic.
apps/api          The server. It also serves the web app.
apps/web          The web app: accounts, uploads, checking, ledger, set-aside, dates.
packages/ui       The screens and styles that the web app and the demo share.
apps/demo         The product website, the dashboard and the working screens, built into one page.
                  It bundles packages/domain and packages/ai minified from the same source.
evals             Documents, truth, scoring, rules that must hold, reports.
mobile/ios        The iPhone app, in Swift 6 and SwiftUI. Its logic is a package of its own.
docs              Design, decisions, sprints, test plan, runbook, handoffs, tax sources, competitors.
```

The screens are on a [design canvas](https://claude.ai/artifact/RmQuhiTkLdjbHETFqTmmca), private to its owner.

Read next: [how work gets in](CONTRIBUTING.md), [the API](docs/api.md), [handoff for a developer](docs/handoff/developer.md), [handoff for a designer](docs/handoff/design.md), [design](docs/design.md), [decisions](docs/adr/README.md), [test plan](docs/test-plan.md), [runbook](docs/runbook.md), [performance](docs/performance.md), [sprint 1](docs/sprints/sprint-1.md) and [backlog](docs/sprints/backlog.md), [merge records](docs/pull-requests/README.md), [screens and frames](docs/design/README.md), [tax sources](docs/tax-sources.md), [competitors](docs/competitors.md), [latest eval report](evals/reports/mock-latest.md).
