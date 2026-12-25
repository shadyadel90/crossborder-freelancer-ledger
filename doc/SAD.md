# 3ala Ganb system architecture

This is the AKF system architecture document. It links the existing decisions instead of copying them. Read [design](../docs/design.md), [ADR index](../docs/adr/README.md), [API](../docs/api.md), [OpenAPI](./API.yaml), [schema snapshot](./SCHEMA.sql), [runbook](../docs/runbook.md).

Nothing is deployed. The server listens on `127.0.0.1:8787`. See [runbook](../docs/runbook.md) and [ADR 0021](../docs/adr/0021-a-release-for-every-merge.md).

## C4 context

```mermaid
flowchart LR
  F[Freelancer] --> W[Web app]
  F --> P[iPhone app]
  A[Accountant] --> W
  S[Staff] --> M[Admin panel]
  W --> API[3ala Ganb server]
  P --> API
  M --> API
  API --> DB[(PostgreSQL 16)]
  API --> FS[Page files by region]
  API --> G[Reader gateway]
```

## Containers

| Container | Path | Role |
|---|---|---|
| Domain | `packages/domain` | Money, FX snapshots, rule packs, set-aside, calendar, ledger. No outside imports |
| AI gateway | `packages/ai` | Schema check, instruction scan, limits, failover, mock and live adapters |
| Database | `packages/db` | Migrations `001`..`012`, scoped transactions, four login roles |
| Files | `packages/files` | Type sniff, region paths, retention date |
| Notify | `packages/notify` | Reminder failover and caps. Channels are doubles |
| i18n / UI | `packages/i18n`, `packages/ui` | English and Arabic screens shared by web and demo |
| API | `apps/api` | Fastify server, also serves the web app |
| Web / demo | `apps/web`, `apps/demo` | Signed-in product and the static demo page |
| iPhone | `mobile/ios/Ledger` | Swift 6 logic tested on Linux. Screens never compiled |

## Active AKF components

| ID | 3ala Ganb mapping | Decision |
|---|---|---|
| 01 Identity | Argon2id, hashed session tokens, recovery code, sign-in limits | [0010](../docs/adr/0010-an-email-finds-its-workspace-by-hash.md), [0011](../docs/adr/0011-sessions-and-getting-back-in.md) |
| 02 IAM / tenancy | `app.in_scope`, FORCE RLS, owner / viewer | [0002](../docs/adr/0002-row-security-in-postgresql.md) |
| 03 Ledger money | Whole minor units, immutable FX snapshots, corrections as new rows | [0001](../docs/adr/0001-money-as-whole-numbers.md), [0004](../docs/adr/0004-rates-are-kept-and-entries-never-change.md), [0012](../docs/adr/0012-one-step-into-the-ledger.md) |
| 06 Documents | Quarantine, type check, SHA-256 uniqueness, timed deletion | [0019](../docs/adr/0019-pages-go-when-their-time-is-up.md) |
| 07 Audit | Workspace hash chain, staff hash chain, append-only triggers | [0016](../docs/adr/0016-the-history-is-a-chain.md), [0017](../docs/adr/0017-an-admin-panel-without-a-way-in.md) |
| 13 Approvals | Second person checks, second rate needs a reason, admin cannot act on themselves | [0015](../docs/adr/0015-a-second-person-checks.md) |
| 16 Observability | JSON logs, `x-trace-id`, `/healthz`, `/readyz` | [0020](../docs/adr/0020-one-image-and-a-log-without-people.md). Blueprint below |
| 17 Infra | One local image, no production host | [0020](../docs/adr/0020-one-image-and-a-log-without-people.md), [0022](../docs/adr/0022-host-the-demo-page-alone.md). Blueprint below |
| 18 AI gateway | Propose only, daily caps, mock by default | [0003](../docs/adr/0003-a-model-only-proposes.md), [0006](../docs/adr/0006-a-small-gateway-of-our-own.md) |
| 21 Frontend | Quiet paper, one line at a time, logical CSS, RTL | [0013](../docs/adr/0013-one-set-of-screens.md), [design system](./design_system.md) |
| 22 Mobile | Encrypted outbox, Keychain session, contract fixtures | [iPhone handoff](../docs/handoff/iphone.md) |
| Slot 22+ | Country rule packs as data | [0005](../docs/adr/0005-rule-packs-are-data.md), [roadmap](../docs/multi-country-roadmap.md) |

Pruned for this product: payments capture, booking, catalog, subscriptions billing, CRM, chat, geo dispatch, RAG, tool-calling agents.

## Runtime data flow

1. Upload: type from the first 512 bytes, quarantine, SHA-256 unique in the workspace.
2. Read: gateway proposes lines. Nothing enters the ledger.
3. Confirm and lock: one transaction stores confirmation, FX snapshot and entry. Triggers require the signed-in person and recompute the home amount.
4. Set-aside: domain arithmetic on locked effective entries, using the workspace pack.
5. Accountant check: viewer only, and not the person who locked the entry.
6. Staff: `ledger_admin` sees people and usage counts, never amounts. Changes go through security-definer functions. Looks through the admin API write `staff_log` (`012`).

## Tenancy and residency today

Every money row carries `tenant_id`, `region_id`, `country_code`. Countries map to regions in `countries`:

| Country | Region | Home currency |
|---|---|---|
| EG | me-central | EGP |
| GB | eu-central | GBP |
| US | us-east | USD |

One database holds every region. Page files sit under a region folder. Separate regional databases and buckets are a design, not built. See [design](../docs/design.md).

## 16-Observability

Current state, already built:

- `/healthz` is liveness. It does not open the database.
- `/readyz` checks the app role, the extractor role and the storage folder, each within two seconds, and names the part that fails.
- Each reply carries `x-trace-id`. A valid `traceparent` is kept.
- Logs are one JSON object per line. Emails, tokens, keys, codes, account numbers and long numbers are scrubbed. The route pattern is logged, never the raw address.
- The AI gateway has a circuit breaker, a daily call cap and a daily micro-USD cap.

Production blueprint, not built:

| Signal | Target | Alert |
|---|---|---|
| Availability of `/readyz` | 99.5% monthly | Page when `/readyz` fails for 2 minutes |
| API error ratio, excluding 4xx | under 0.5% of requests | Page when 5xx exceeds 1% for 5 minutes |
| Lock latency p95 | under 400 ms on the production shape | Ticket when p95 exceeds 800 ms for 15 minutes |
| Extraction circuit | closed in steady state | Ticket when the circuit stays open 10 minutes |
| Audit chain | `intact: true` | Page when `GET /v1/audit/check` or `npm run audit:verify` reports a break |
| Staff log chain | `check.brokenAt` null | Page on a break |
| Daily AI spend | under the configured micro-USD cap | Ticket at 80% of the cap |

Rules for a later collector:

- Keep `/healthz` free of third-party calls.
- Never put email, token, amount or file name in a metric label.
- Sample healthy traces; keep every error trace.
- Alert on `/readyz`, chain breaks, and disk for page storage. Do not alert on a single 401.
- OpenTelemetry was turned down while nothing collected traces ([ADR 0020](../docs/adr/0020-one-image-and-a-log-without-people.md)). Add it only with a collector and a PII scrubber.

## 17-Infra

Current state: `docker compose` on one machine, PostgreSQL 16, four `NOBYPASSRLS` roles, files on disk, bind to loopback. The demo page may later be hosted alone ([ADR 0022](../docs/adr/0022-host-the-demo-page-alone.md)). The API is not hosted.

Production blueprint, not built:

```mermaid
flowchart TB
  subgraph edge [Edge]
    TLS[HTTPS terminator]
  end
  subgraph me [me-central]
    API1[API]
    PG1[(PostgreSQL)]
    B1[Page bucket]
  end
  subgraph eu [eu-central]
    API2[API]
    PG2[(PostgreSQL)]
    B2[Page bucket]
  end
  subgraph us [us-east]
    API3[API]
    PG3[(PostgreSQL)]
    B3[Page bucket]
  end
  TLS --> API1
  TLS --> API2
  TLS --> API3
  API1 --> PG1
  API1 --> B1
  API2 --> PG2
  API2 --> B2
  API3 --> PG3
  API3 --> B3
  FX[Live FX feed] --> API1
  FX --> API2
  FX --> API3
```

Data residency:

- A workspace is created in the region of its country and never moves by a silent copy.
- Rows and page bytes stay in that region. Cross-region read is a failed test, not a feature.
- Backups stay in the same region. A restore drill runs `npm run audit:verify`.
- Staff metadata (email, country, suspend flag) needs a written residency decision before any region split. Today it lives in the same database.

Live FX feed:

- Today a person types the rate, or the demo uses `SAMPLE` tables in `evals/story.ts`.
- A live feed may propose a rate. The person still confirms it. The entry still stores digits, source, `asOf` and `isSample: false` only after that confirmation.
- The feed never writes `ledger_entries`. A missing or stale quote leaves the line waiting (`RATE_NEEDED`).
- Store the provider name as `source`. Keep the sample path for offline tests.
- Cache quotes per pair and day. A second different rate for the same currency and day still needs `reason`.

Deployment gates before any real user:

1. HTTPS, secrets from the environment, non-root image (already true of the local image).
2. Regional databases, backups, a tested restore.
3. Someone is told when `/readyz` fails.
4. Email proof, staff second factor, staff-read grant closure ([security issues](./security_issues.md)).
5. At least one accountant-signed pack. Demo packs stay marked illustrative.

Expand-and-contract remains the migration rule: add a new file, never edit `001`..`012`.

## Linked ADRs

All 23 records: [docs/adr/README.md](../docs/adr/README.md).

| ADR | Decision |
|---|---|
| [0001](../docs/adr/0001-money-as-whole-numbers.md) | Money is a whole number of the smallest unit |
| [0002](../docs/adr/0002-row-security-in-postgresql.md) | PostgreSQL row security separates tenants |
| [0003](../docs/adr/0003-a-model-only-proposes.md) | A model proposes and a person decides |
| [0004](../docs/adr/0004-rates-are-kept-and-entries-never-change.md) | Each entry keeps its rate, and entries never change |
| [0005](../docs/adr/0005-rule-packs-are-data.md) | Tax rules are data, and the demo rates are not official |
| [0006](../docs/adr/0006-a-small-gateway-of-our-own.md) | A small gateway of our own stands before the providers |
| [0007](../docs/adr/0007-node-runs-the-source.md) | Node runs the TypeScript source |
| [0008](../docs/adr/0008-the-demo-is-the-product-code.md) | The demo page runs the product's own code |
| [0009](../docs/adr/0009-a-blind-set-scores-the-reader.md) | Documents the author has not seen score the reader |
| [0010](../docs/adr/0010-an-email-finds-its-workspace-by-hash.md) | An email finds its workspace by its hash |
| [0011](../docs/adr/0011-sessions-and-getting-back-in.md) | Cookie, phone token, recovery code |
| [0012](../docs/adr/0012-one-step-into-the-ledger.md) | Confirming and locking are one transaction |
| [0013](../docs/adr/0013-one-set-of-screens.md) | Web app and demo share screens |
| [0014](../docs/adr/0014-the-product-is-called-keepside.md) | First product name, Keepside |
| [0024](../docs/adr/0024-the-product-is-called-3ala-ganb.md) | Product name 3ala Ganb |
| [0015](../docs/adr/0015-a-second-person-checks.md) | A second person checks |
| [0016](../docs/adr/0016-the-history-is-a-chain.md) | Workspace history is a hash chain |
| [0017](../docs/adr/0017-an-admin-panel-without-a-way-in.md) | Admin panel has no way into a ledger |
| [0018](../docs/adr/0018-rows-carry-what-lists-need.md) | Rows carry list fields |
| [0019](../docs/adr/0019-pages-go-when-their-time-is-up.md) | Pages go when their time is up |
| [0020](../docs/adr/0020-one-image-and-a-log-without-people.md) | One image, log without people |
| [0021](../docs/adr/0021-a-release-for-every-merge.md) | Release for every merge, no deployment |
| [0022](../docs/adr/0022-host-the-demo-page-alone.md) | Host the demo page alone |
| [0023](../docs/adr/0023-what-ends-when-someone-leaves.md) | What ends when someone leaves |
