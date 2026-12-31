# The API

What the web app and the iPhone app use. JSON over HTTP, on `http://127.0.0.1:8787` on a local machine. The same contract in OpenAPI 3.1 is [doc/API.yaml](../doc/API.yaml).

- **Amounts** are text with a dot, such as `"1850.00"`, next to a currency code. Never a JSON number. Clients show them and do no arithmetic with them.
- **Dates** are `YYYY-MM-DD`. Times are UTC in ISO form.
- **Refusals** look like `{ "error": { "code": "RATE_NEEDED", "message": "..." } }`. Clients translate the code. The message is for a person reading the response by hand.
- **Unknown fields** in a request are refused, and so is an empty body that claims to be JSON.
- **Currencies:** the 155 of [currencies.json](../packages/domain/rules/currencies.json), each with the decimals of ISO 4217.
- **Countries:** the 243 codes that `GET /v1/countries` gives.
- **Any route** can answer `BAD_REQUEST` (400), `SIGN_IN` (401), `NOT_FOUND` (404) or `INTERNAL` (500). After the last one nothing was saved.
- **A phone** sends `Authorization: Bearer <token>`. **The web page** holds the token in a cookie and sends `x-ledger-client: web`, without which nothing can be changed. It may also send `x-ledger-person` with the `userId` it was opened for, and gets 409 `OTHER_PERSON` when someone else is signed in by now.
- **Nothing is kept:** every answer says `cache-control: no-store`, except `GET /v1/countries`, which is the same for everyone and may be kept for an hour.
- **A viewer** can read everything in its workspace. Routes that change something answer 403 `READ_ONLY`.

## People

| Route | Send | Get |
|---|---|---|
| `POST /v1/accounts` | `email`, `password` (10 to 200), `name`, `country`, two letters, `device` (`browser` or `phone`) | `token`, `expiresAt`, `recoveryCode`, shown once |
| `POST /v1/sessions` | `email`, `password`, `device` | `token`, `expiresAt` |
| `POST /v1/sessions/renew` | nothing | A new `token`. The old one stops working |
| `DELETE /v1/sessions` | nothing | 204. Ends this session |
| `POST /v1/recovery` | `email`, `code`, `password`, `device` | `token`, `expiresAt`, the next `recoveryCode`. Every other session ends |
| `GET /v1/me` | | `userId`, `email`, `name`, `role`, `country`, `region`, `homeCurrency`, `currencies` (home first, then the ones used lately) |
| `POST /v1/me/password` | `current`, `password` | 204. Other sessions end |
| `POST /v1/me/recovery-code` | `password` | A new `recoveryCode`. The old one stops working |
| `POST /v1/me/close` | `password` | 204. The person is cleared and the ledger stays. When it is the owner, everyone they let in loses access and open invitations end |

Codes: `EMAIL_TAKEN`, `WRONG_SIGN_IN`, `WRONG_CODE`, `SIGN_IN`, `WAIT` (429, with `Retry-After` in seconds), `BUSY`.

## The accountant

An owner invites someone to look. That person reads the whole workspace, leaves checks on entries, and changes nothing else.

| Route | Who | Send | Get |
|---|---|---|---|
| `POST /v1/invitations` | Owner | nothing | `code`, shown once, and `expiresAt`, a week later. The owner passes it on. Nothing is sent |
| `POST /v1/invitations/accept` | Anyone with a code | `code`, `email`, `password`, `name`, `device` | `token`, `expiresAt`, `recoveryCode`, as at sign-up. The code works once |
| `GET /v1/people` | Both | | `people`: `userId`, `name`, `email`, `role`, `joinedAt` |
| `POST /v1/people/:id/remove` | Owner | nothing | 204. Signs the accountant out for good. Their checks stay without a name |
| `POST /v1/entries/:id/checks` | Accountant | `state` (`checked` or `question`), `note`, needed for a question | `state`, `note`, `by`, `at`. The newest check of an entry counts |

## Suggestions, and asking an accountant

| Route | Who | Send | Get |
|---|---|---|---|
| `GET /v1/suggestions?taxYear=` | Both | | `taxYear`, `borrowed`, `disclaimer`, `suggestions`: `id`, `text`, `ask` (a question the app cannot answer, or null), `source`, `away`. Only those whose condition fits what came in that year. Empty for a country without a file |
| `POST /v1/suggestions/:id/away?taxYear=` | Owner | nothing | 204. It stays away for that tax year |
| `GET /v1/help` | Both | | `listed`, whether the team knows a real accountant for the country, and `request`, or null: `id`, `question`, `language`, `taxYear`, `state` (`open`, `offered`, `accepted`), `askedAt`, `accountant` (`id`, `name`, `country`, `licence`, `issuer`, `languages`, `checkedBy`, `checkedOn`, `sample`) once one is offered |
| `POST /v1/help` | Owner | `question`, up to 1000 characters, `language` | 201, as above. One request at a time and five a day |
| `POST /v1/help/:id/accept` | Owner | `accountantId`, the one that was shown | 201 with an invitation: `code`, shown once, and `expiresAt`. Nothing is sent |
| `POST /v1/help/:id/decline` | Owner | `accountantId` | 204. The request is open again, and that accountant is not offered twice |
| `POST /v1/help/:id/close` | Owner | nothing | 204, from any state |

Codes: `ONE_REQUEST`, `TOO_MANY_REQUESTS` (429), `HELP_STEP`, `NOTE_NEEDED`. The history of the workspace gets ids and never the words of the question.

Codes of invitations and checks: `WRONG_INVITATION`, `TOO_MANY_INVITATIONS`, `EMAIL_TAKEN`, `WAIT`, `SECOND_PERSON`, `NOTE_NEEDED`.

## Pages

| Route | Send | Get |
|---|---|---|
| `POST /v1/documents` | The bytes, as `application/octet-stream`, up to 10 MB, with the percent-encoded name in `x-file-name` | `documentId`, `mediaType`, `deleteAfter` |
| `GET /v1/documents?before=<id>` | | `documents`, newest first: `documentId`, `fileName`, `mediaType`, `uploadedAt`, `deleted`, `lines`, `done`. `next` is the id for the next page of the list, or null |
| `GET /v1/documents/:id` | | The same, `pages`, `deleteAfter`, and `reading`: `extractionId`, `provider`, `mode`, `flags`, `lines`, `text`, `trace`. Null before the first reading |
| `GET /v1/documents/:id/page?page=1` | | A picture, or plain text for a CSV |
| `POST /v1/documents/:id/extract` | nothing | A new reading. It proposes and stores nothing in the ledger |

A line has `date`, `description`, `direction` (`in` or `out`), `amount`, `currency`, any of which can be null, and `entryId` once it is in the ledger.

`lines` is null for a page that has not been read, and 0 when nothing could be read.

A page is deleted after `deleteAfter`, six years after the end of the year it arrived in. Its row and its entries stay, and its picture answers 410 `FILE_DELETED`.

Codes: `EMPTY`, `TOO_LARGE`, `UNKNOWN_TYPE`, `TYPE_MISMATCH`, `DUPLICATE` (409, with the `documentId` of the first copy), `PAGE_SETTLED`, `FILE_DELETED`.

## The ledger

Fields are `date`, `description`, `direction`, `amount`, `currency`, all five every time, as the person confirmed them. Another currency than the home one also needs `rate`: `{ "rate": "50.125", "source": "...", "asOf": "2026-11-02" }`. When the newest rate kept for the same currency and day is another one, `reason` is needed too, up to 200 characters.

| Route | Send | Get |
|---|---|---|
| `POST /v1/preview` | Fields, `rate` | `amount`, `home`, `rate`, `taxYear`, `setAside` after, `change`, `level`, `figure`, `why`. `change` is 0.00 when there is no figure before or after. Stores nothing |
| `POST /v1/extractions/:id/lines/:line/lock` | Fields, `rate`, and `sameAs` or `notSameAs` after a `SAME_PAYMENT` | `entryId`, `amount`, `home`, `rate`, `edited`. One transaction |
| `POST /v1/entries` | Fields, `rate`, `key`, and `sameAs` or `notSameAs` after a `SAME_PAYMENT` | The same, for money with no readable page. `key` is a UUID the client makes up once per entry. Sent again after a lost answer it gets 409 `ALREADY_DONE`, which means the first one arrived |
| `GET /v1/entries/:id` | | One entry, as in the list |
| `POST /v1/entries/:id/correct` | Any of the fields, `rate`. Only what was wrong, at least one. `notSameAs` after a `SAME_PAYMENT` | The new entry. The first rate stays while the day and the currency stay. A new day or currency needs `rate`, unless the entry is in the home currency |
| `POST /v1/entries/:id/void` | `reason`, up to 200 characters | `entryId`, `voided`. For an entry that should not be there, such as one typed twice. It stays in the list and no longer counts |
| `GET /v1/entries?before=<next>` | | `entries`, newest first, 50 at a time: both amounts, `fx`, `readBy`, `replaced`, `correctsEntryId`, `date`, `description`, `direction`, `confirmedAt`, `confirmedBy`, `lockedAt`, `fx.reason`, `check` (null, or `state`, `note`, `by`, `at`), `edited`. A voided entry has `replaced` true and `voided` (`reason`, `by`, `at`); others have no `voided`. `notSameAs` is there only when the person said that it is another payment than those entries. `next` or null |
| `GET /v1/entries.csv` | | The whole ledger, for an accountant |

Codes: `BAD_DATE`, `FUTURE_DATE`, `BAD_DIRECTION`, `BAD_AMOUNT`, `BAD_CURRENCY`, `RATE_NEEDED`, `BAD_RATE`, `RATE_SOURCE`, `BAD_RATE_DATE`, `RATE_REASON`, `OLD_READING`, `ALREADY_DONE`, `ALREADY_CORRECTED`, `ALREADY_VOIDED`, `REASON_NEEDED`, `SAME_PAYMENT`.

**A rate to offer.** `GET /v1/rates?from=USD&to=EGP&day=2026-11-02`, for the owner and the accountant, gives `offer` and `reason`, one of them null. `offer` has `rate`, `source` (`ecb` or `treasury`), `name` to send as the source of the rate, `day` to send as `asOf`, `quarterly`, and `through`: the third currency it went through, or null. It is never from after the day, and at most 7 days older when daily and 100 when quarterly. `reason` is `NO_RATE`, `SAME_CURRENCY` or `OUT_OF_RANGE`, for a rate an entry cannot hold well enough. Show the source, the day and both marks, and let the person decide ([ADR 0035](adr/0035-rates-from-two-public-sources.md)). Codes: `BAD_CURRENCY`, `BAD_DATE`, `FUTURE_DATE`.

**One payment twice.** When the entry looks like one that counts already ([ADR 0025](adr/0025-ask-before-the-same-payment-counts-twice.md)), nothing is saved and the answer is 409 `SAME_PAYMENT` with `entries`, at most three: `entryId`, `date`, `description`, `direction`, `amount`, `home` and `page` (null for one typed by hand, or `documentId`, `fileName`, `kind`). Send the same request again with one answer. `sameAs`, one of those ids, adds nothing and gets 201 with that `entryId` and `repeats: true`. `notSameAs`, all of those ids, writes the entry. A line closed this way has the `entryId` of the entry it repeats, and `repeats: true`, in `GET /v1/documents/:id`.

## Figures

| Route | Get |
|---|---|
| `GET /v1/overview` | `today`, `setAside`, `waiting` (`count` and the first five lines with `documentId`, `extractionId`, `line`, `fields`), `pages` (`unread`, `unreadable`), `questions`, entries an accountant asked about, `deadlines` (three), `income` (`months`, then `rows` with `currency`, `original`, `home`, `byMonth`, `waiting`), `conversions` (four) |
| `GET /v1/set-aside?taxYear=` | `taxYear`, `currency`, `receipts`, `expenses`, `profit`, `setAside`, `yours`, `buckets` with `name` (`en`, `ar`) and their bands, `entries` counted, `pack`, `taxYearStart`, `disclaimer`, and how the figure came about: `level` (`official`, `estimate`, `basic`), `figure`, `why` (`NO_RULES`, `CLOSED` or null), `scheme`, `schemes`, `own` in hundredths of a percent, `borrowed` (the year of the rules when it is not this one), `readOn`, `notCounted`, `was` (the version the last entry used, when the rules changed since). **When `figure` is false, `setAside` is a zero for older apps and must not be shown as "no tax"** |
| `POST /v1/tax-choice`, owner only, with `taxYear` and `scheme` or `percent` (`"22.5"`), or neither to go back | 201 with the new `set-aside`. Codes: `UNKNOWN_SCHEME`, `BAD_PERCENT` |
| `GET /v1/countries`, no session | `countries`: `code`, `currency`, `level`. Names come from the system of whoever shows them |
| `GET /v1/rules?taxYear=` | The rule file of the person's country as it is, with `askedYear`, `borrowed`, `disclaimer` and `signed`: null, or `name`, `licence`, `on` and `sample` of the accountant who signed exactly this file. A country without a file gets one with no scheme and no date |
| `GET /v1/deadlines` | `today`, `level`, `taxYearStart`, `deadlines`: `id`, `kind`, `name` and `when` in both languages, `labelKey`, `date`, `movedFrom`, `taxYear`, `confidence`, `appliesWhen`, `source`, `reminders` |
| `GET /v1/deadlines.ics?language=` | The same dates as a calendar file to download, in `en` or `ar`. A country without dates gets an empty calendar |
| `GET /v1/usage` | `calls`, `microUsd`, `simulatedMicroUsd` for today |
| `GET /v1/audit?before=<next>` | `events`, newest first, 50 at a time: `seq`, `at`, `action`, `subjectId`, `actorKind`, `by`, `assistedBy`, `detail`, `sha256`. `next` or null |
| `GET /v1/audit/check` | `events`, `intact`, `brokenAt`, and `last`, the newest hash. Every hash is computed again |

## Reminders

Each person has their own, the accountant too, and nobody else in the workspace sees them. Everything starts off. **The server sends no email yet: messages are only prepared.** The phone apps set their notices themselves, from `GET /v1/deadlines` and `daysAhead`. They send `web` back as they found it.

| Route | Send | Get |
|---|---|---|
| `GET /v1/reminders` | | `daysAhead` (1, 3, 7, 14, 30 or null for off), `web`, whether the web app shows notices while it is open, `email`, `emailDelivery`: `"staged"` means that no email leaves this server, and `calendar`: null, or `madeAt` of the live address |
| `PUT /v1/reminders` | `daysAhead`, `web`, optional `email` and `language` (`en`, `ar`, for the messages) | The same. `web` and `email` need a number of days. What is left out stays as it is, except that `daysAhead` null turns `email` off |
| `POST /v1/calendar-link` | `language` | 201 with `path`, shown once. The client puts the address of the server before it. The address made before ends |
| `DELETE /v1/calendar-link` | | 204, or 404 when there is none |
| `GET /calendar/<secret>.ics`, no session | | The dates as RFC 5545, `Cache-Control: private, no-store`: the duty, its day and the source, with an alarm the chosen days before. No amount and no name. A wrong address and an ended one get the same 404. After 30 misses from one place the answer is 429 `WAIT` |

Only a hash of the secret is kept. The log has the pattern of the route and not the address. A proxy in front of the server keeps a log of its own, and has to leave this path out of it. Closing the account ends the address, and an account on hold gives none. Code: `DAYS_NEEDED`.

## Admin

For the people who run the service, on `/admin`, with a sign-in of its own. Only the web page uses it: the session is a cookie, and every change needs `x-ledger-client: web`. No route returns an amount, a page or a history.

| Route | Who | Get |
|---|---|---|
| `POST /admin/v1/sessions`, `DELETE /admin/v1/sessions`, `GET /admin/v1/me`, `POST /admin/v1/me/password` | Staff | Sign in, sign out, who I am, a new password |
| `GET /admin/v1/numbers` | Staff | `countries` with counts of people, `days` with pages read and their cost, `mail` with `mode` and how many messages are `waiting`, `staged`, `sent` and `failed` |
| `GET /admin/v1/people?search=&country=&before=` | Staff | `people`: `userId`, `name`, `email`, `role`, `country`, `region`, `joinedAt`, `suspendedAt`. `next` or null |
| `POST /admin/v1/people/:id/suspend`, `.../restore` | Admin | 204 |
| `GET /admin/v1/staff` | Staff | The team |
| `POST /admin/v1/staff`, with `email`, `name`, `role` | Admin | `staffId`, and `password`, shown once |
| `POST /admin/v1/staff/:id`, with `role` or `disabled` | Admin | 204. They have to sign in again |
| `GET /admin/v1/log?before=` | Staff | `events`, `next`, and `check`, which says whether the chain fits |
| `GET /admin/v1/countries` | Staff | `countries`, all of them: `code`, `level`, `version`, `readOn` (oldest source), `signed`, `workspaces`, `waiting` |
| `GET /admin/v1/requests?state=&country=&after=` | Staff | `requests`, the longest wait first, `open` when no state is given: `id`, `country`, `language`, `taxYear`, `state`, `question` (null once closed), `askedAt`, `accountant`, `sample`, `turnedDown`. `next` or null. No name and no email |
| `POST /admin/v1/requests/:id/offer`, with `accountantId` | Admin | 204. Only one of the same country who is not disabled and was not turned down |
| `GET /admin/v1/accountants` | Staff | `accountants`, with `file`: the version they can sign and `signedOn` |
| `POST /admin/v1/accountants`, with `name`, `country`, `licence`, `issuer`, `languages`, `checkedOn` | Admin | `accountantId`. A licence that starts with `SAMPLE-` makes a sample |
| `POST /admin/v1/accountants/:id/disable` | Admin | 204. Open offers of this accountant are taken back, and their signatures stop showing |
| `POST /admin/v1/accountants/:id/signatures`, with `country`, `taxYear`, `version`, `signedOn` | Admin | 204. The server takes the hash from its own file |

Codes: `WRONG_ACCOUNTANT`, `ALREADY_LISTED`, `ALREADY_SIGNED`, `UNKNOWN_RULES`, `BAD_DATE`, `FUTURE_DATE`, `NEW_PASSWORD`, `SAME_PASSWORD`, `ADMIN_ONLY`, `NOT_YOURSELF`. A person on hold gets `SUSPENDED` (403) when they sign in.

Every response with a tax figure carries the disclaimer. Clients show it in those words.
