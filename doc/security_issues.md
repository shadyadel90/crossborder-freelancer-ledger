# 3ala Ganb security issues

Audit date: 24 December 2026. Scope: current `main` plus this branch. No real PII, statements or secrets were used.

Related: [ADR 0017](../docs/adr/0017-an-admin-panel-without-a-way-in.md), [ADR 0002](../docs/adr/0002-row-security-in-postgresql.md), [ADR 0016](../docs/adr/0016-the-history-is-a-chain.md), [ADR 0020](../docs/adr/0020-one-image-and-a-log-without-people.md), [runbook](../docs/runbook.md).

## Meta-audit: `staff_read` in `008_admin.sql`

### What the SQL does

```sql
GRANT SELECT (tenant_id, region_id, country_code, user_id, email, display_name, role, joined_at, anonymized_at, suspended_at) ON users TO ledger_admin;
GRANT SELECT ON ai_usage TO ledger_admin;
CREATE POLICY staff_read ON users FOR SELECT TO ledger_admin USING (true);
CREATE POLICY staff_read ON ai_usage FOR SELECT TO ledger_admin USING (true);
```

`users` and `ai_usage` already have `ENABLE` and `FORCE ROW LEVEL SECURITY` from `003_rls.sql`, with `in_scope` for the workspace roles. `staff_read` is a second policy for `ledger_admin` only. `USING (true)` means that role sees every row those grants allow, in every tenant.

That is intentional for the admin panel: staff must list people across workspaces. The role still cannot read `password_hash`, `recovery_sha256`, `phone_e164`, amounts, pages or workspace history. Tests: `the admin role cannot read a single amount, page or history, whatever the code does`.

### The gap

AKF component 07 asks for a watchmen record when staff read sensitive rows (`TC-IMP-04`, `TC-ARC-08`). Before this branch:

- `staff_log` recorded mutations only: `person.suspended`, `person.restored`, `staff.added`, `staff.role`, `staff.disabled`, `staff.enabled`, `staff.password`.
- `GET /admin/v1/people`, `GET /admin/v1/numbers`, `GET /admin/v1/staff` and `GET /admin/v1/log` read names, emails or usage and wrote nothing.
- [ADR 0017](../docs/adr/0017-an-admin-panel-without-a-way-in.md) left out "A log of what staff looked at, as they can see names and emails."

A support password, or a stolen `ledger_admin` session, could list every email with no staff-log event.

### What this branch changes

`packages/db/migrations/012_staff_reads.sql` adds `app.staff_note_read(action, detail)`. The admin routes call it after a successful look:

| Route | Action | Detail kept |
|---|---|---|
| `GET /admin/v1/people` | `people.listed` | `count`, `searched` (boolean). No search text, no email |
| `GET /admin/v1/numbers` | `numbers.read` | country and day counts |
| `GET /admin/v1/staff` | `staff.listed` | `count` |
| `GET /admin/v1/log` | `staff.log.read` | `count` |

The function refuses a missing staff session, an unknown action, and any detail that contains `@`. The staff log stays append-only and hash-chained.

Test: `a look at people or the staff log is written down, and a direct table read is not`.

### What is still open

The grants and `USING (true)` policies are unchanged. A client that connects as `ledger_admin` can still run:

```sql
SELECT email, display_name FROM users;
SELECT * FROM ai_usage;
```

That path does not call `app.staff_note_read`, so it leaves no staff-log row. The new test proves that direct read.

Exact remediation, for a later migration, after the admin routes stop using table `SELECT`:

```sql
-- Later migration, not applied here.
REVOKE SELECT ON users FROM ledger_admin;
REVOKE SELECT ON ai_usage FROM ledger_admin;
DROP POLICY staff_read ON users;
DROP POLICY staff_read ON ai_usage;

-- Then expose reads only through SECURITY DEFINER functions that
-- 1. require app.staff_id of a live staff row,
-- 2. INSERT the staff_log event,
-- 3. return the same columns the panel already shows.
-- Example shape:
--   app.staff_list_people(search text, before uuid)
--   app.staff_count_numbers(today date)
```

Until that revoke lands, treat the API log as the control for the product path, and treat a stolen database password for `ledger_admin` as an unlogged read of names and emails.

Also still open from ADR 0017: no second factor for staff.

## Guardrails already in force

| ID | Rule | Where |
|---|---|---|
| TC-SEC-AUTH | Argon2id, hashed tokens, recovery code, sign-in limits | `004_accounts.sql`, `011_limits.sql`, `accounts.ts` |
| TC-SEC-RLS | FORCE RLS, missing scope reads empty | `003_rls.sql`, isolation tests |
| TC-SEC-WORM | Append-only ledger, confirmations, FX, extractions, audit, staff log | `002_guards.sql`, `008_admin.sql` |
| TC-SEC-HUMAN | Model cannot confirm or lock | `require_human`, domain ledger |
| TC-SEC-SOD | Second person check, admin `NOT_YOURSELF` | `006_accountant.sql`, `008_admin.sql` |
| TC-SEC-CSRF | Web changes need `x-ledger-client: web` | `context.ts` |
| TC-SEC-IDOR | Guessed ids across tenants find nothing | isolation and API tests |
| TC-SEC-LOG | Logs scrub emails, tokens, keys | `log.ts`, health tests |
| TC-SEC-UPLOAD | Type from bytes, 10 MB cap, duplicate hash | `packages/files`, documents routes |
| TC-SEC-XSS | Page text never becomes markup | `packages/ui` tests |
| TC-SEC-CSV | Formula-looking descriptions escaped | API CSV test |
| TC-SEC-SECRET | Gitleaks on every commit | `.github/scan-secrets.sh` |

## Other open issues

| ID | Issue | Severity | Mitigation now | Later fix |
|---|---|---|---|---|
| SEC-01 | Staff table read without a log, see above | High for production | API looks are logged | Revoke `ledger_admin` SELECT, function-only reads |
| SEC-02 | No staff second factor | High for production | First password must be changed | Backlog story |
| SEC-03 | Email is not proved | High for production | Invented addresses only | Send mail, confirm address |
| SEC-04 | One database for all regions | High for production residency | Region on every row and path | Separate databases and buckets |
| SEC-05 | No backups or restore drill | High for production | Local disk only | Daily regional backup, restore + `audit:verify` |
| SEC-06 | Sample FX and illustrative tax | High if shown as fact | Disclaimer, `SAMPLE`, `ILLUSTRATIVE_*` | Live feed + accountant-signed packs |
| SEC-07 | Instruction scan is a warning light | Medium | Model cannot lock | Keep human confirm |
| SEC-08 | Audit chain cannot see a cut tail without the last hash kept elsewhere | Medium | `GET /v1/audit/check` returns `last` | Store the head off the database |
| SEC-09 | iPhone screens never compiled | Medium | Logic tests on Linux | Build on a Mac |
| SEC-10 | Demo page, if hosted, is public synthetic data | Low | No server on that page | Keep it that way |

## OWASP mapping

| OWASP API | 3ala Ganb control | Gap |
|---|---|---|
| Broken object level | RLS + scoped ids | Staff list is cross-tenant by design |
| Broken authentication | Argon2id, limits, hashed tokens | No email proof, no staff MFA |
| Broken property level | Unknown JSON fields refused | |
| Unrestricted resource | 10 MB upload, daily AI caps, hash gate | No load test |
| Broken function level | Viewer read-only, support cannot change | |
| SSRF | No user-supplied fetch URL | Live FX later must allowlist hosts |
| Security misconfiguration | Loopback bind, `no-store`, CSP on pages | Nothing deployed |
| Injection | Parameterised SQL | |
| Improper inventory | `/doc/API.yaml` now lists routes | |
| Unsafe consumption | Model output schema-checked | Live models never called |

## Privacy

Synthetic data only. Logs must not gain names. Staff-log detail must not gain emails. Closing an account clears personal fields and keeps ledger rows ([ADR 0023](../docs/adr/0023-what-ends-when-someone-leaves.md)).
