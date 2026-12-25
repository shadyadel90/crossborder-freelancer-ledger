# 3ala Ganb business requirements

Canonical AKF business brief for 3ala Ganb, the product in this repository (`crossborder-freelancer-ledger`). Existing pages stay the working notes: [README](../README.md), [design](../docs/design.md), [tax sources](../docs/tax-sources.md), [competitors](../docs/competitors.md), [ADR index](../docs/adr/README.md).

> Estimates only. NOT licensed tax, legal, or accounting advice. Verify every rule pack with a licensed accountant in your jurisdiction.

## Problem

A freelancer paid in one currency and taxed in another needs a ledger that:

1. Reads messy statements and receipts.
2. Waits for a person to confirm every field.
3. Keeps the exchange rate used for each locked entry.
4. Shows how much to set aside under a named, versioned rule pack.

A model may copy text. It may not confirm, lock, store a rate, or add amounts. See [ADR 0003](../docs/adr/0003-a-model-only-proposes.md).

## Who it is for

| Person | Need |
|---|---|
| Freelancer (owner) | Sign up in `EG`, `GB` or `US`, upload pages, confirm lines, lock entries, see set-aside and dates |
| Accountant (viewer) | Read one workspace, leave a check or a question, change nothing else |
| Support | See who has an account, counts of pages read, the team, and the staff log. No amounts, pages or workspace history |
| Admin | Support rights, plus put a person on hold, restore them, and change the team. Never themselves |

Sample people in the seed are invented. No real statement, name, key or tax number belongs in this repository.

## In scope today

- Money as whole minor units ([ADR 0001](../docs/adr/0001-money-as-whole-numbers.md)).
- PostgreSQL row security by tenant, region and country ([ADR 0002](../docs/adr/0002-row-security-in-postgresql.md)).
- Demo rule packs for Egypt, the United Kingdom and the United States. Rates and bands are illustrations, not official tables ([ADR 0005](../docs/adr/0005-rule-packs-are-data.md), [tax sources](../docs/tax-sources.md)).
- Sample FX rates marked `SAMPLE` on every entry ([ADR 0004](../docs/adr/0004-rates-are-kept-and-entries-never-change.md)).
- Web app, static demo page, HTTP API, admin panel, iPhone logic. Arabic and English.
- Hash-chained workspace history and a separate staff log ([ADR 0016](../docs/adr/0016-the-history-is-a-chain.md), [ADR 0017](../docs/adr/0017-an-admin-panel-without-a-way-in.md)).

## Out of scope

Bank connections, filing a return, taking payment, official tax rates, a live FX provider, production hosting, separate regional databases, email proof, a second factor for staff, and StoreKit billing. The [backlog](../docs/sprints/backlog.md) lists later stories. [ADR 0021](../docs/adr/0021-a-release-for-every-merge.md) records that a merge files a release and deploys nothing.

## Markets and packs

| Code | Region today | Home currency | Pack status |
|---|---|---|---|
| `EG` | `me-central` | EGP | `ILLUSTRATIVE_DEMO_ONLY` / `CONFIGURABLE_DEMO_POLICY` |
| `GB` | `eu-central` | GBP | same |
| `US` | `us-east` | USD | same |

Germany (`DE`), the United Arab Emirates (`AE`), Singapore (`SG`) and Brazil (`BR`) are roadmap only. See [multi-country roadmap](../docs/multi-country-roadmap.md). They are not sign-up countries. No pack in this repository holds a licensed or official rate.

## Regulatory posture

- Every tax figure carries the disclaimer, word for word.
- Packs load only when `status` is `ILLUSTRATIVE_DEMO_ONLY` and every rate is `ILLUSTRATIVE_NOT_OFFICIAL`.
- Dates that the packs use were checked against public authority pages on 23 December 2026. Current brackets were left out on purpose.
- A later official pack needs a licensed accountant in that country, a named sign-off, and a new pack version. The disclaimer stays.

## Success for this documentation pass

- The ten AKF files in `doc/` exist and point at the current code, migrations and tests.
- Staff looks through the admin API leave a staff-log event. Direct `ledger_admin` table reads remain an open SQL gap, written in [security issues](./security_issues.md).
- Multi-country expansion is a blueprint. Code packs stay at `EG` / `GB` / `US` until every existing test can stay green and the disclaimer stays explicit.
