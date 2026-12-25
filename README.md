# 3ala Ganb

**3ala Ganb** (على جنب, "to one side") is a ledger for freelancers paid in one currency and taxed in another. It reads messy statements and receipts, waits for a person to confirm every field, keeps the exchange rate used for each entry, and works out how much to set aside. Rule packs for Egypt, the UK and the US, in Arabic and English.

> Estimates only. NOT licensed tax, legal, or accounting advice. Verify every rule pack with a licensed accountant in your jurisdiction.

<img src="docs/design/screenshots/overview-desktop-en.webp" alt="The overview: 2,358.01 GBP to set aside, three lines that wait, and the next date">

| One line at a time | Into the ledger, with its rate | The same in Arabic |
|---|---|---|
| <img src="docs/design/screenshots/page-phone-en.webp" alt="A statement, and one line read from it with a button that says it is right" width="250"> | <img src="docs/design/screenshots/confirm-phone-en.webp" alt="A line in euros with its rate, about to go into the ledger" width="250"> | <img src="docs/design/screenshots/overview-phone-ar.webp" alt="The overview in Arabic, right to left" width="250"> |

Everything here is synthetic: people, companies, banks, amounts and exchange rates. The tax rates are illustrations and deliberately not the official ones. This is a portfolio project. It has never been deployed and has no users. The product was called Keepside until 25 December 2026. The repository, its packages and the iPhone app keep their earlier names, see [ADR 0024](docs/adr/0024-the-product-is-called-3ala-ganb.md).

## Run it

```sh
docker compose up --build                                      # http://127.0.0.1:8787
docker compose exec server node apps/api/src/seed-demo.ts      # sample people to sign in as
```

Without Docker you need Node 22.18 or later, PostgreSQL 16, and `tesseract` with English and Arabic:

```sh
npm ci
npm run seed:demo     # starts a local database and prints who can sign in
npm start             # http://127.0.0.1:8787, the admin panel on /admin
```

No key is needed. To use real models, copy `.env.example` to `.env`, fill it in, and start commands with `node --env-file=.env`. Everything else, from tests to backups, is in the [runbook](docs/runbook.md).

### Sample data

`npm run seed:demo` fills the local database with three invented freelancers, an accountant for each and a team of two. It prints their addresses and the one password they share. Then `npm start` and sign in.

| Country | Freelancer | Accountant | What is there |
|---|---|---|---|
| Egypt | Nour, in Arabic | Hala | Dollars and euros turned into Egyptian pounds. An Arabic statement, a receipt whose date could not be read, a page with dates that can be read two ways |
| UK | Robin | Morgan | Pounds, dollars and euros. A receipt too blurred to read, a statement with an order hidden in it |
| US | Casey | Avery | Euros, pounds, yen and Kuwaiti dinars beside dollars. A page with no currency, a receipt with an order hidden in it |

About 40 entries are locked, and 13 lines wait for a person. One amount was corrected, and each accountant has checked two entries and asked about one. The data goes in through the same routes that people use, so the history and the rules are real.

## How it fits together

```mermaid
flowchart LR
  subgraph people [People]
    F[Freelancer]
    A[Accountant]
    S[Support team]
  end
  F --> W[Web app]
  F --> P[iPhone app]
  A --> W
  S --> M[Admin panel]
  W --> API
  P --> API
  M --> API
  API[Server<br>TypeScript, Fastify] --> G[Gateway<br>limits, failover, checks]
  G --> R[Reader<br>two model adapters<br>or the offline stand-in]
  API --> E[Rules and arithmetic<br>whole numbers, no model]
  API --> D[(PostgreSQL 16<br>row security, five roles)]
  API --> K[Pages on disk<br>by region, deleted on time]
```

The one rule: **a model may copy text and may not decide anything.** It cannot confirm a field, lock an entry, store a rate or add two numbers, and the code, the server and the database each refuse it.

```mermaid
sequenceDiagram
  actor F as Freelancer
  participant S as Server
  participant R as Reader
  participant D as Database
  actor A as Accountant
  F->>S: Uploads a page
  S->>S: Type, size, fingerprint, quarantine
  S->>R: Text only, orders in it marked
  R-->>S: Proposed lines
  S-->>F: One line at a time, gaps left open
  F->>S: Says each line is right, gives the rate
  S->>D: Confirmation, rate and entry in one transaction
  D->>D: Checks the person, the arithmetic and the history chain
  A->>S: Checks the entry, or asks about it
```

## What was measured

On 25 December 2026. The timings are from the 23rd. GitHub repeats everything else on every pull request.

| What | Result | Measured on |
|---|---|---|
| Unit tests | 102 of 102 pass | Node 22 |
| Server and database tests | 137 of 137 pass | A real PostgreSQL 16, through the unprivileged roles |
| Web app, end to end | 19 of 19 pass. No axe-core violation on 34 screens and states, in two languages, two sizes, light and dark. One test uses the keyboard alone, two magnify the page four times | Headless Chromium |
| iPhone app, logic only | 67 of 67 pass | Swift 6 on Linux. **No screen has been compiled** |
| Safety rules in the evals | 11 of 11 hold | The gateway, with test doubles that misbehave on purpose |
| Blind documents read fully right | 7 of 14 | **The offline mock, not a language model** |
| Development documents read fully right | 16 of 17 | **The offline mock, not a language model** |
| Overview with 15,000 entries | 1,164 ms before, 37 ms after | One machine, see [performance](docs/performance.md) |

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
| iPhone app: sign-up, pages, locking, ledger, set-aside, dates, accountant | The logic is built and tested with Swift 6 on Linux. **The screens are written and have never been compiled**, because that needs a Mac. [What they should look like](docs/design/iphone), drawn from their source |
| StoreKit | **Stub.** No product, no price, no billing |
| Accountant access, checks and questions | Built and tested |
| Audit history, chained by hash | Built and tested. It cannot see events cut off its end without a copy of the last hash |
| Admin panel | Built and tested. **No second factor yet** |
| Exchange rates | **Samples**, marked as such on every entry |
| Tax rates | **Illustrative**, not official |

## More screens

| | |
|---|---|
| <img src="docs/design/screenshots/website-desktop-en.webp" alt="The website: one line of a sample page, waiting for a person"> The website | <img src="docs/design/screenshots/overview-desktop-ar.webp" alt="The overview in Arabic, laid out from the right"> Overview in Arabic |
| <img src="docs/design/screenshots/ledger-desktop-en.webp" alt="The ledger, one row for each entry"> Ledger | <img src="docs/design/screenshots/dates-desktop-en.webp" alt="The next date in large type, the others under it"> Dates and their sources |
| <img src="docs/design/screenshots/history-desktop-en.webp" alt="The history, checked: nothing was changed"> History | <img src="docs/design/screenshots/admin-people-desktop-en.webp" alt="The admin panel, with people and no amounts"> Admin panel |

| Loading | Empty | Error | Offline |
|---|---|---|---|
| <img src="docs/design/screenshots/state-loading-phone-en.webp" alt="Loading" width="190"> | <img src="docs/design/screenshots/state-empty-phone-en.webp" alt="No pages yet" width="190"> | <img src="docs/design/screenshots/state-error-phone-en.webp" alt="The ledger could not be loaded" width="190"> | <img src="docs/design/screenshots/state-offline-phone-ar.webp" alt="No connection, in Arabic" width="190"> |

All 56 pictures, and how to take them again: [design notes](docs/design/README.md).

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
doc               AKF brief, architecture, schema snapshot, OpenAPI, journeys, security, tests, handoff.
```


## Read next

| For | Page |
|---|---|
| Working on it | [How work gets in](CONTRIBUTING.md), [handoff for a developer](docs/handoff/developer.md), [the API](docs/api.md), [test plan](docs/test-plan.md) |
| Running it | [Runbook](docs/runbook.md), [performance](docs/performance.md), [releases](https://github.com/shadyadel90/crossborder-freelancer-ledger/releases) |
| Why it is this way | [Design](docs/design.md), [24 decisions](docs/adr/README.md), [tax sources](docs/tax-sources.md), [competitors](docs/competitors.md), [AKF brief](doc/BRD.md) |
| Multi-country plan | [Roadmap](docs/multi-country-roadmap.md). Demo packs today: Egypt, UK, US |
| How it looks | [Design notes](docs/design/README.md), [handoff for a designer](docs/handoff/design.md), [handoff for the iPhone app](docs/handoff/iphone.md) |
| What was done, what is next | [Sprint 1](docs/sprints/sprint-1.md), [sprint 2](docs/sprints/sprint-2.md), [backlog](docs/sprints/backlog.md), [checks](.github/workflows/checks.yml), [latest eval report](evals/reports/mock-latest.md) |
