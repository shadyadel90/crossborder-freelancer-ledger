# 3ala Ganb

**Know what to set aside before you spend it.** 3ala Ganb (على جنب, "to one side") is a ledger for freelancers paid in one currency and taxed in another. It reads statements and receipts, waits for a person to confirm every field, and works out how much to keep for tax. Rule packs for Egypt, the UK and the US, in Arabic and English.

[Live demo](https://keepside-demo.lessons-brain.workers.dev/) · [How to run it](#run-it) · [What is not real yet](#what-is-not-real-yet)

![Three phone screens: check one line of a statement, the amount set aside for tax, and the next tax deadline](docs/showcase/hero.webp)

*The new iPhone design. It is not in the code yet. Every name and amount is invented.*

[Watch the design in 27 seconds](docs/showcase/tour.mp4), with quiet music.

> Estimates only. NOT licensed tax, legal, or accounting advice. Verify every rule pack with a licensed accountant in your jurisdiction.

## The problem

A freelancer with clients abroad gets messy statements, several currencies and a rate that changes every day. The tax bill comes later, in local money. A wrong line or a forgotten rate is easy to miss, and hard to explain to an accountant.

## The idea

**A model may copy text and may not decide anything.** It proposes lines. A person confirms each field, gives the rate and locks the entry. The rate stays with the entry, so the number can always be explained.

## The screens

| It reads the statement | One amount is unclear | Saved, with the new total | The ledger by month |
|---|---|---|---|
| ![Reading a statement: a line moves down the page](docs/showcase/reading.webp) | ![A blurred amount: type it, or photograph that line again](docs/showcase/unclear.webp) | ![Three lines saved, and the amount now set aside for tax](docs/showcase/effect.webp) | ![The ledger, grouped by month](docs/showcase/ledger.webp) |
| Nothing is saved while it reads. | It asks. It does not guess. | One number to remember. | Income and fees, line by line. |

The web app as it runs today:

![The web app: 2,358.01 GBP to set aside, three lines that wait, and income by currency](docs/design/screenshots/overview-desktop-en.webp)

## The motion

<table><tr><td><img src="docs/showcase/motion.gif" width="260" alt="The set-aside amount counts up from zero, then a question from the accountant appears under it"></td><td>

**The number builds up in front of you.**

1. The amount to set aside counts up from zero.
2. It stops, and stays the biggest thing on the screen.
3. Only then does the next thing appear: a question from the accountant.

One number first, then one thing to do.

</td></tr></table>

## Under the hood

- Money is whole numbers, never floating point. The set-aside comes from fixed rules.
- The code, the server and PostgreSQL each refuse a model that tries to confirm, lock or store a rate.
- Row security separates people, and a hash chain shows if the history was changed.
- Text on a page that looks like an instruction is marked, and never followed.

### How it fits together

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

A model cannot confirm a field, lock an entry, store a rate or add two numbers, and the code, the server and the database each refuse it.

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

## Checks

| What | Result |
|---|---|
| Unit tests | 102 of 102 pass |
| Server and database tests, on a real PostgreSQL 16 | 137 of 137 pass |
| Browser tests, one with the keyboard alone | 19 of 19 pass |
| Overview with 15,000 entries, on one machine | 37 ms, from 1,164 ms |

Measured on 25 December 2026, except the timing, which is from the 23rd. GitHub repeats the tests on every pull request. [Every result](docs/status.md).

## What is not real yet

- The live demo is one page with sample data. The full app, with its server and database, has only run on a local machine. It has no users.
- The reader is an offline stand-in, not a language model. It read 7 of 14 unseen test documents fully right.
- Tax rates and exchange rates are samples, and no email or reminder is sent.
- The iPhone screens are written in Swift and have never been compiled.

[Part by part](docs/status.md#what-is-real-and-what-is-not)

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

`npm run seed:demo` adds three invented freelancers, their accountants and a support team. [Who they are](docs/status.md#sample-data).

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
docs              Showcase, status, design, decisions, sprints, test plan, runbook, handoffs, tax sources, competitors.
doc               AKF brief, architecture, schema snapshot, OpenAPI, journeys, security, tests, handoff.
```

The product was called Keepside until 25 December 2026 ([why it changed](docs/adr/0024-the-product-is-called-3ala-ganb.md)). The repository, its packages and the iPhone app keep their earlier names.

## Read next

| For | Page |
|---|---|
| Working on it | [How work gets in](CONTRIBUTING.md), [handoff for a developer](docs/handoff/developer.md), [the API](docs/api.md), [test plan](docs/test-plan.md) |
| Running it | [Runbook](docs/runbook.md), [performance](docs/performance.md), [releases](https://github.com/shadyadel90/crossborder-freelancer-ledger/releases) |
| Why it is this way | [Design](docs/design.md), [24 decisions](docs/adr/README.md), [tax sources](docs/tax-sources.md), [competitors](docs/competitors.md), [AKF brief](doc/BRD.md) |
| Multi-country plan | [Roadmap](docs/multi-country-roadmap.md). Demo packs today: Egypt, UK, US |
| How it looks | [Design notes](docs/design/README.md), [handoff for a designer](docs/handoff/design.md), [handoff for the iPhone app](docs/handoff/iphone.md) |
| What was done, what is next | [Sprint 1](docs/sprints/sprint-1.md), [sprint 2](docs/sprints/sprint-2.md), [backlog](docs/sprints/backlog.md), [checks](.github/workflows/checks.yml), [latest eval report](evals/reports/mock-latest.md) |
