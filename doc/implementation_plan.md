# 3ala Ganb implementation plan

Production rollout plan. Nothing here is deployed. [ADR 0021](../docs/adr/0021-a-release-for-every-merge.md) still holds: a merge files a release and hosts nothing.

## Execution protocol

1. Read [SAD](./SAD.md), [security issues](./security_issues.md), [test scenarios](./test_scenarios.md), [API](./API.yaml), [schema](./SCHEMA.sql), and the ADR named by the slice.
2. Pre-flight: list tables, routes, screens, guardrails, and `TC-*` ids. Do not start a slice that needs a UI file owned by an open polish pull request unless that pull request has merged.
3. Done means the slice tests pass and the disclaimer still appears on every tax figure.
4. New database work is a new migration file. Never edit `001`..`012`.

## Slice 0. Documentation and staff-look log (this branch)

- AKF `doc/` pack and [multi-country roadmap](../docs/multi-country-roadmap.md).
- `012_staff_reads.sql` and admin API notes for looks.
- Leave `staff_read USING (true)` in place. Record the revoke plan in [security issues](./security_issues.md).

## Slice 1. Close the staff-read SQL gap

Mandatory context: [security issues](./security_issues.md) SEC-01, `008_admin.sql`, `012_staff_reads.sql`, `apps/api/src/admin.ts`.

1. Add security-definer list functions that log, then return the panel columns.
2. Point admin routes at those functions.
3. Revoke `ledger_admin` `SELECT` on `users` and `ai_usage`. Drop `staff_read`.
4. Change the test that currently expects a direct `SELECT email FROM users` to succeed: it must then fail with permission denied, and the staff log must still gain `people.listed` through the API.

## Slice 2. Staff second factor and email proof

Backlog: second factor for the team, prove who owns an email. No real mail in tests. Use a double.

## Slice 3. Live FX feed

Design: [SAD section 17](./SAD.md).

1. Add a quote reader behind the same confirm rule. The feed proposes. The person locks.
2. Allowlist provider hosts. Time out. On failure the line waits with `RATE_NEEDED`.
3. Keep `SAMPLE` tables for offline tests and the demo.
4. Store `source`, `asOf`, digits. `isSample` is false only for a confirmed live quote.
5. A second different rate for the same currency and day still needs `reason`.
6. Tests: stale quote, refused host, person override, sample path unchanged.

Do not present a live quote as a tax-authority rate unless that authority names it.

## Slice 4. Observability

Design: [SAD section 16](./SAD.md).

1. Keep `/healthz` and `/readyz` as they are.
2. Export request counts, 5xx, lock latency, circuit state, AI spend. Low-cardinality labels only.
3. Alert when `/readyz` fails, a hash chain breaks, or 5xx stays high.
4. Optional OpenTelemetry only with a collector and the existing scrubber.

## Slice 5. Regional deployment and residency

Design: [SAD section 17](./SAD.md).

1. Choose a host. HTTPS. Secrets from the environment.
2. One database and one bucket per region (`me-central`, `eu-central`, `us-east`). Later `ap-southeast` and `sa-east` only with new countries.
3. Backups in-region. Restore drill, then `npm run audit:verify`.
4. Prove the other region cannot read rows or files.
5. Demo page may be hosted alone first ([ADR 0022](../docs/adr/0022-host-the-demo-page-alone.md)). The API waits for slices 1, 2 and 5.

## Slice 6. Multi-country pack sign-off

Follow [multi-country roadmap](../docs/multi-country-roadmap.md).

1. Do not open `DE`, `AE`, `SG` or `BR` sign-up in the same change as a first draft pack.
2. Draft one `CONFIGURABLE_DEMO_POLICY` pack with invented bands, citations, `notConfirmed`, and the disclaimer.
3. Add region, currency, API, web, demo, iPhone, Arabic notes, evals, seed, tests.
4. A licensed accountant in that country signs a named version. The illustration mark drops only then. The disclaimer stays.
5. Repeat per country. No pack claims an official rate before that signature.

## Slice 7. Checked current packs

Egypt, UK and US still hold invented bands. An accountant in one of those countries is the first real pack, ahead of a new continent.

## Out of this plan

Bank feeds, filing, payments, official rates copied from memory, and any change to the UI files reserved for [PR 45](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/45).
