# 3ala Ganb user journeys

Each journey names the screen and the API route. The contract is [API.yaml](./API.yaml) and [docs/api.md](../docs/api.md). Amounts stay decimal strings. Every tax reply carries the disclaimer.

Async states on every signed-in screen: loading, empty, error, offline.

## J1. Open a workspace

1. Website or web app, country `EG`, `GB` or `US`.
2. `POST /v1/accounts` with email, password, name, country, device.
3. Show the recovery code once. Store the session as an HttpOnly cookie (web) or a bearer token (phone).
4. `GET /v1/me` fills country, region and home currency.

Empty: a new workspace has no pages. Error: `EMAIL_TAKEN`, `BAD_REQUEST`, `WAIT`.

## J2. Sign in and recover

1. `POST /v1/sessions`. Wrong password and unknown email take the same path.
2. Phone: `POST /v1/sessions/renew` rotates the token.
3. Lost password: `POST /v1/recovery` with the code, then a new code is shown once.
4. `DELETE /v1/sessions` ends this session.

## J3. Page to locked entry

1. Documents: `POST /v1/documents` as `application/octet-stream` with `x-file-name`.
2. `POST /v1/documents/:id/extract` proposes lines, shown one at a time.
3. Person edits and confirms. `POST /v1/preview` shows the home amount and the change to set-aside. Nothing is stored.
4. `POST /v1/extractions/:id/lines/:line/lock` stores confirmation, rate and entry together.
5. Ledger and overview read `GET /v1/entries` and `GET /v1/overview`. Confirmed figures are ink.

A second rate for the same currency and day needs `reason`. A hidden order on the page is shown and not followed.

## J4. Entry by hand, correction, CSV

1. `POST /v1/entries` with a client `key`. A retry after a lost answer returns `ALREADY_DONE`.
2. `POST /v1/entries/:id/correct` writes a new entry and keeps the first rate.
3. `GET /v1/entries.csv` for the accountant. Formula-looking descriptions are escaped.

## J5. Set-aside and dates

1. `GET /v1/set-aside?taxYear=` returns buckets, bands, pack id and disclaimer.
2. `GET /v1/deadlines` returns dates with sources.
3. Figures are estimates from an illustrative pack. They are not a filing.

## J6. Accountant

1. Owner: `POST /v1/invitations`. The code is shown once. Nothing is emailed.
2. Invitee: `POST /v1/invitations/accept`.
3. Viewer reads the workspace. Writes other than checks return `READ_ONLY`.
4. `POST /v1/entries/:id/checks` with `checked` or `question`. The locker cannot check their own entry (`SECOND_PERSON`).
5. Owner: `POST /v1/people/:id/remove`. Checks stay without a name.

## J7. History

1. `GET /v1/audit?before=` newest first, 50 at a time.
2. `GET /v1/audit/check` recomputes the chain.

## J8. Close the account

`POST /v1/me/close` with the password. Personal fields go. Ledger rows stay. If the owner leaves, viewers and open invitations end ([ADR 0023](../docs/adr/0023-what-ends-when-someone-leaves.md)).

## J9. Admin panel

Staff use `/admin` and `/admin/v1/*`. A freelancer session opens nothing there.

| Screen | Route | Who |
|---|---|---|
| Sign in, first password | `POST /admin/v1/sessions`, `POST /admin/v1/me/password` | Staff |
| Numbers | `GET /admin/v1/numbers` | Staff. Writes `numbers.read` |
| People | `GET /admin/v1/people` | Staff. Writes `people.listed` |
| Hold / restore | `POST /admin/v1/people/:id/suspend` or `restore` | Admin |
| Team | `GET /admin/v1/staff`, `POST /admin/v1/staff`, `POST /admin/v1/staff/:id` | Look: staff. Change: admin |
| Changes | `GET /admin/v1/log` | Staff. Writes `staff.log.read` |

No admin route returns an amount, a page or a workspace history. Support can look and cannot change. An admin cannot change their own staff row (`NOT_YOURSELF`).

## J10. iPhone

The same `/v1` routes. The outbox keeps a photo taken offline and sends it once. Contract fixtures live under `mobile/ios/Ledger/Tests/LedgerCoreTests/Fixtures`. Screens have never been compiled. See [iPhone handoff](../docs/handoff/iphone.md).

## Countries not on these journeys

`DE`, `AE`, `SG` and `BR` have no sign-up path. See [multi-country roadmap](../docs/multi-country-roadmap.md).
