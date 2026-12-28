# Keepside live handoff

Updated 24 December 2026. Product code on `main` is the Sprint 2 ledger. This file is the AKF live handoff. Older notes: [developer](../docs/handoff/developer.md), [designer](../docs/handoff/design.md), [iPhone](../docs/handoff/iphone.md), [runbook](../docs/runbook.md).

> Estimates only. NOT licensed tax, legal, or accounting advice. Verify every rule pack with a licensed accountant in your jurisdiction.

## Current main

- Branch base: `main` at merge of pull request 43, Sprint 2 written down.
- Countries: `EG`, `GB`, `US`. Demo packs, illustrative rates.
- FX: person-entered or `SAMPLE`. No live feed.
- Deploy: nothing. Local `127.0.0.1:8787`. [Runbook](../docs/runbook.md).
- Tests: unit, database/API, evals, web E2E, iPhone logic, four CI workflows. See [test plan](../docs/test-plan.md).

## Open pull requests

| PR | Branch | What | Status on 24 Dec 2026 |
|---|---|---|---|
| [44](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/44) | `cursor/keepside-demo-preview-b956` | Commits the finished demo page under `keepside/` for static preview | Open. Not merged |
| [45](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/45) | `cursor/keepside-refero-polish-36d0` | UI polish: canvas, charcoal ink, Arabic hero dates. Touches `packages/ui/src/styles.css`, `apps/demo/src/index.html`, `apps/demo/src/main.ts`, `apps/web/src/web.css` | Open. Not merged |

This AKF branch does not edit those four UI files, so 45 can merge without a conflict from this work. 44 adds demo preview files this branch does not touch.

The audit note that listed only PR 44 is out of date: 45 is also open.

## This branch

- Canonical `doc/` pack: BRD, SAD (including 16-Observability and 17-Infra blueprints), SCHEMA.sql, API.yaml, design system, journeys, security, tests, implementation plan, this handoff.
- [Multi-country roadmap](../docs/multi-country-roadmap.md) for DE, AE, SG, BR. No new code packs.
- Staff API looks write `staff_log`. Direct `ledger_admin` reads of `users` / `ai_usage` remain unlogged. See [security issues](./security_issues.md).

## Blueprint inventory

| File | Role |
|---|---|
| [BRD.md](./BRD.md) | Requirements and market posture |
| [SAD.md](./SAD.md) | Architecture, observability, infra, ADR links |
| [SCHEMA.sql](./SCHEMA.sql) | Read-only snapshot of migrations `001`..`013` and `015` |
| [API.yaml](./API.yaml) | OpenAPI 3.1 |
| [design_system.md](./design_system.md) | Carbon-copy vs ink, RTL |
| [user_journeys.md](./user_journeys.md) | Screen to API |
| [security_issues.md](./security_issues.md) | Guardrails and staff_read gap |
| [test_scenarios.md](./test_scenarios.md) | `TC-*` map |
| [implementation_plan.md](./implementation_plan.md) | Rollout slices |
| [Handoff.md](./Handoff.md) | This page |

Existing `docs/` pages stay. `doc/` links to them. It does not replace them.

## Next

1. Review and merge or close 44 and 45 on their own.
2. Close SEC-01 by revoking staff table reads.
3. Staff MFA, email proof, backups, regional databases.
4. Live FX feed with human confirm.
5. Accountant sign-off for one current pack before any new country.

## Still not real

Live models never called. iPhone screens never compiled. No screen-reader pass. No production host. No official tax rate. No real user.
