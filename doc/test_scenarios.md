# 3ala Ganb test scenarios

AKF `TC-*` matrix mapped to tests that already exist. Commands: [test plan](../docs/test-plan.md). Names below are the `test("...")` strings, or Swift `@Test` names.

Passing means every named test and every eval safety rule. The reading score is a measurement.

## How to run

| Level | Command |
|---|---|
| Types | `npm run typecheck` |
| Unit | `npm test` |
| Database and API | `npm run db:local && npm run test:db` |
| Evals | `npm run evals` |
| Web E2E | `npm run db:local && npm run test:e2e` |
| iOS logic | `swift test` in `mobile/ios/Ledger` |
| Full local gate | `npm run check` after `db:local` |

## Identity and session (01)

| TC | Scenario | Existing test |
|---|---|---|
| TC-AUTH-01 | Argon2id hashes, wrong password refused | `passwords are stored as Argon2id, and a wrong one is refused` |
| TC-AUTH-02 | Unknown email and wrong password look the same | `no token, a made-up token, or a token moved to another country: 401` |
| TC-AUTH-03 | Recovery code works once | `a recovery code works once, ends every session and gives a new code` |
| TC-AUTH-04 | Sign-in wait after failures | `guessing a password: the wait starts after five tries, and the right password does not skip it` |
| TC-AUTH-05 | Office NAT is not locked by one neighbour | `a full office can sign in, and wrong tries from its address still count` |
| TC-AUTH-06 | Cookie HttpOnly, no token in JSON for the browser | `the browser gets a cookie its scripts cannot read, and no token` |
| TC-AUTH-07 | Phone renews and the old token dies | `a phone swaps its token for a new one, and the old one stops working` |
| TC-AUTH-08 | Parallel renewals leave one session | `renewing one token many times at once gives one session, and none outlives a new password` |
| TC-AUTH-09 | Suspended person cannot sign in | `a suspended person is signed out at once, and their own history says so` |
| TC-AUTH-10 | iPhone session keeper | `manyCallersShareOneRenewal`, `aCallOfTheLastPersonNeverUsesTheTokenOfTheNext` |

## Tenancy (02)

| TC | Scenario | Existing test |
|---|---|---|
| TC-IAM-01 | FORCE RLS on every tenant table | `every table with a tenant column has forced row security` |
| TC-IAM-02 | No scope reads empty | `with no scope set, every table reads as empty` |
| TC-IAM-03 | Guessed foreign ids find nothing | `guessing another tenant's ids finds nothing` |
| TC-IAM-04 | Write into another scope refused | `writing a row into another scope is refused` |
| TC-IAM-05 | Email hash finds one workspace | `an email finds its own workspace and no other, and the list cannot be read` |
| TC-IAM-06 | Country stays in its region | `a workspace cannot sit in a region its country is not assigned to` |
| TC-IAM-07 | Viewer cannot write | `a viewer can look and cannot write` |
| TC-IAM-08 | Other window cannot write this ledger | `a window that belongs to someone else writes nothing into this ledger` |

## Money, FX, packs (03 / 22+)

| TC | Scenario | Existing test |
|---|---|---|
| TC-PAY-01 | Whole minor units | `parses with the decimals each currency has` |
| TC-PAY-02 | Extra decimals refused | `refuses extra decimals instead of rounding them away` |
| TC-PAY-03 | Half away from zero | `rounds half away from zero, on both sides` |
| TC-PAY-04 | Domain and database convert alike | `the database and the domain engine convert to the same minor unit, 2,000 random cases` |
| TC-PAY-05 | Pack bands, hand worked | `UK demo pack, worked by hand`, `Egypt demo pack, worked by hand`, `US demo pack, worked by hand` |
| TC-PAY-06 | Disclaimer on every pack | `every pack carries the disclaimer word for word and says it is a demo` |
| TC-PAY-07 | Set-aside API carries disclaimer | `the set-aside counts locked entries, adds up, and carries the disclaimer` |
| TC-PAY-08 | Rate stays with the entry | `a rate keeps the digits it was given` |
| TC-PAY-09 | Second rate needs a reason | `a second rate for the same currency and day needs a reason, and keeps it` |
| TC-PAY-10 | Locked rows never change | `locked entries and their evidence are never changed, even by the owner` |

## Documents (06)

| TC | Scenario | Existing test |
|---|---|---|
| TC-DOC-01 | Type from bytes | `every fixture is recognised by its content` |
| TC-DOC-02 | Disguised program refused | `upload: a disguised program is refused and nothing is left behind` |
| TC-DOC-03 | Duplicate in the same workspace | `upload: accepted, then refused as a duplicate, then allowed for someone else` |
| TC-DOC-04 | Settled page not read again | `a page with a locked line is not read again, and an old reading cannot be used` |
| TC-DOC-05 | Retention | `a page past its date loses its file, its text and its trace, and its entries stay` |
| TC-DOC-06 | Files stay in region folders | `each country's files stay under its region` |

## Audit and staff log (07)

| TC | Scenario | Existing test |
|---|---|---|
| TC-AUD-01 | UPDATE blocked | `locked entries and their evidence are never changed, even by the owner` |
| TC-AUD-02 | DELETE / TRUNCATE blocked | `every change staff make is in a log that cannot be edited` (`DELETE FROM staff_log`) |
| TC-AUD-03 | Hash chain fits | `the chain of a workspace fits, and each event follows the one before` |
| TC-AUD-04 | Tamper found | `an event that was changed is found, even with the rules switched off` |
| TC-AUD-05 | Deleted middle event found | `an event that was taken out is found` |
| TC-AUD-06 | Concurrent writers one chain | `twenty steps at once still make one chain` |
| TC-RED-01 | No names in workspace events | `no name, email or free text goes into an event` |
| TC-IMP-04 | Staff look at people is logged | `a look at people or the staff log is written down, and a direct table read is not` |
| TC-ARC-08 | Watchmen log on staff log read | same test, plus `staff.log.read` from `GET /admin/v1/log` |
| TC-SEC-04 | Cross-tenant audit isolation | `another tenant or country cannot use these ids` |
| TC-SEC-10 | Cursor pages, no offset | `a long ledger comes a page at a time, with nothing lost or repeated` |

`TC-IMP-04` still fails for a direct `ledger_admin` `SELECT`. That remainder is recorded in [security issues](./security_issues.md).

## Approvals (13)

| TC | Scenario | Existing test |
|---|---|---|
| TC-WF-01 | Model cannot confirm or lock | `a model cannot confirm and cannot lock` |
| TC-WF-02 | Lock needs a person | `confirming and locking need a person, and the row must name that person` |
| TC-WF-03 | Second person check | `an entry is checked by someone who did not lock it, and the newest check counts` |
| TC-WF-04 | Support cannot change | `support looks, and only an admin changes` |
| TC-WF-05 | Admin cannot act on themselves | `an admin adds, changes and disables staff, but never themselves` |
| TC-WF-06 | Preview stores nothing | `a preview shows the amount and the change to the set-aside, and stores nothing` |

## Observability (16)

| TC | Scenario | Existing test |
|---|---|---|
| TC-OBS-01 | traceparent kept | `every request leaves one line with its route and a trace id that the caller gets too` |
| TC-OBS-03 | PII scrubbed | `a whole visit, from sign-in to a locked line, writes nothing private to the log` |
| TC-RES-01 | Circuit opens and recovers | `circuit breaker opens, lets one trial through, and closes on success` |
| TC-RES-09 | Liveness vs readiness | `healthy and ready are two questions, and the answer names the part that fails` |
| TC-OBS-08 | SLO burn alerts | Not built. Blueprint in [SAD](./SAD.md) |

## Infra (17)

| TC | Scenario | Existing test |
|---|---|---|
| TC-INF-01 | Image is not root | `.github/workflows/container.yml` |
| TC-CIC-01 | Gitleaks | `.github/scan-secrets.sh` |
| TC-CIC-04 | DB integration on CI | `.github/workflows/checks.yml` |
| TC-DR-04 | PITR restore | Not built |
| TC-MIG-01 | Expand-and-contract | Process: new migration files only |

## AI gateway (18)

| TC | Scenario | Existing test |
|---|---|---|
| TC-AI-01 | Schema refuses extra fields | `schema: numbers, extra fields and prose are refused` |
| TC-AI-02 | Instruction scan | `instruction scan: English, Arabic, split lines, hidden marks, and ordinary text` |
| TC-AI-03 | Key never in the trace | `a key never reaches the trace` |
| TC-AI-04 | Daily cap | `the daily limit is kept in the database and stops further calls` |
| TC-AI-05 | Hidden order not followed | `an order hidden in a page is shown and not followed, and a renamed program is refused` |
| TC-RET-05 | Zero-hit refusal floor | Not applicable: 3ala Ganb has no RAG retriever |

## Frontend and journeys (21)

| TC | Scenario | Existing test |
|---|---|---|
| TC-E2E-01 | Upload to locked entry | `a page goes from upload to a locked entry, and every screen agrees` |
| TC-E2E-02 | Hand entry, correction, CSV | `an entry by hand, its correction, and the CSV` |
| TC-E2E-03 | Accountant invite and question | `an accountant is invited, asks about an entry, and cannot change it` |
| TC-E2E-04 | Admin hold and restore | `an admin puts a person on hold and lets them back in, and support can only look` |
| TC-E2E-05 | Keyboard alone | `a line goes from the page to the ledger with the keyboard alone, and the focus can be seen` |
| TC-E2E-06 | Offline keeps work | `without a connection nothing is lost, and nobody sees another person's page` |
| TC-E2E-07 | Disclaimer exact words | `the disclaimer is on the notice in its exact words in both languages` |
| TC-E2E-08 | XSS | `text from a page or a person never becomes markup` |
| TC-UI-RTL | Arabic layout | E2E and demo walk, both languages |

## Mobile (22)

| TC | Scenario | Existing test |
|---|---|---|
| TC-MOB-01 | Server fixtures decode | `theOverviewIsRead`, `everyAnswerAboutTheSamplePeopleIsRead` |
| TC-MOB-02 | Offline outbox once | `aPhotoTakenOfflineArrivesOnceAlthoughAReplyIsLostAndTheAppRestarts` |
| TC-MOB-03 | Disclaimer word for word | `theDisclaimerIsWordForWord` |
| TC-MOB-04 | Contract codes have sentences | `everyCodeOfTheContractHasASentence` |
| TC-MOB-05 | Phone answers match server | `the iPhone app is tested against what the server sends today` |

## Known gaps

Same list as [test plan](../docs/test-plan.md): no live model, iPhone screens never compiled, no screen reader, no load test, no backup restore, page walk in Chromium only. Multi-country packs `DE` / `AE` / `SG` / `BR` have no tests because they are not in the product.
