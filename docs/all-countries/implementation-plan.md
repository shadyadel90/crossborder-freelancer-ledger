# Implementation plan

Table changes are new migrations. This work uses 014 to 029. Nothing old is edited.

| Step | What | Where | Roll back |
|---|---|---|---|
| 1 | File format, engine fields, validator, loader, Egypt 2026 | `packages/domain` | Revert. No screen reads it yet |
| 2 | Currencies and countries table, tax year on the history, choices of a person (scheme, own percentage). `GET /v1/countries`, `GET /v1/rules` | `014_countries.sql`, `apps/api` | Point the server back at the old packs. The tables can stay |
| 3 | Web and demo read the pack from the server or the page. Level, sources, scheme, own percentage | `packages/ui`, `apps/web`, `apps/demo`, `packages/i18n` | Revert |
| 4 | Countries, one batch in each pull request | `packages/domain/rules` | Remove the file. The country falls back a level |
| 5 | Correct and remove. Same payment | `020_same_payment.sql`, web screens | Remove the refusal first, then the question |
| 5b | The same three on the phones: Android, then iPhone | `mobile/android`, `mobile/ios` | Revert. The server does not change |
| 6 | Suggestions | rule files, `packages/domain`, screens | Remove the lines from the files |
| 7 | Accountant requests, signatures, Countries page | `016_accountants.sql`, `apps/api/src/admin.ts`, panel | Hide the page. Rows stay |
| 8 | Reminders | `017_reminders.sql`, `packages/notify`, `apps/api` | Turn the job off with a setting |
| 9 | Exchange rates | `021_published_rates.sql`, `packages/domain`, `apps/api`, web. The phones after that | `LEDGER_RATES=off` |
| 10 | Android, then iPhone | `mobile` | Revert. The server still answers old apps |

The server's answers only gain fields. An older phone app keeps working.

## Checks on every pull request

Types, unit, database, evals, web end to end, page walk and audit, and Android when its paths change. Merge only when every one is green. A merge files a public release by [ADR 0021](../adr/0021-a-release-for-every-merge.md).
