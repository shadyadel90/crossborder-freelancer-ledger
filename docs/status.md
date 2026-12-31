# What was measured, and what is real

The short version is in the [README](../README.md).

## What was measured

The first three rows on 30 December 2026, the others on 23 December. GitHub repeats all of it on every pull request, except the timings.

| What | Result | Measured on |
|---|---|---|
| Unit tests | 188 of 188 pass | Node 22 |
| Server and database tests | 195 of 195 pass on the machine this was written on with a stand-in for the text reader | A real PostgreSQL 16, through the unprivileged roles |
| Web app, end to end | 28 of 28 pass, with the same stand-in. No axe-core violation on 51 screens and states, in two languages, two sizes, light and dark. One test uses the keyboard alone, two magnify the page four times | Headless Chromium |
| iPhone app, logic only | 67 of 67 pass | Swift 6 on Linux. The screens are walked through on a simulated iPhone |
| Safety rules in the evals | 11 of 11 hold | The gateway, with test doubles that misbehave on purpose |
| Blind documents read fully right | 7 of 14 | **The offline mock, not a language model** |
| Development documents read fully right | 16 of 17 | **The offline mock, not a language model** |
| Overview with 15,000 entries | 1,164 ms before, 37 ms after | One machine, see [performance](performance.md) |

The offline mock is a small rule-based program behind the same interface as a real model. Its scores say nothing about how a model would do. The blind documents were written by a separate AI agent that was told not to open the reader's code, and the reader was not changed to fit them. Two later changes were prompted by development documents: Arabic text order in PDFs, and how a description is chosen. The blind score was the same before and after.

## What is real, and what is not

| Part | State |
|---|---|
| Money, FX, set-aside, calendar, ledger rules | Built and tested |
| PostgreSQL schema, row security, person-only locking | Built and tested on a real PostgreSQL |
| Web app: sign-up to locked entry, corrections, CSV, recovery | Built and tested in a browser. Runs locally only |
| Correcting any field, removing an entry, and the question about the same payment | Built and tested in the server, the database and the web app. **The phones change only the amount and cannot answer the question**: such a lock is refused there. Not in the demo. The limits of the question are guesses, tried on invented payments only |
| HTTP API | Built and tested. Runs locally only |
| Accounts: sign-up, sign-in with a limit on tries, recovery code | Built and tested. **No email is sent or checked**, so nothing proves who owns an address |
| Gateway: schema check, one repair, failover, limits, cost | Built and tested |
| Names, account numbers and contact details hidden from the model | Built and tested on invented pages. **It misses a bare name** with no label, title or "from" beside it, and some phone numbers and addresses |
| Two real-provider adapters | Built, tested against fake HTTP replies. **Never called live** |
| Costs shown | **Simulated**, from invented prices |
| Reminders by email | An outbox, one hourly job behind `LEDGER_REMINDERS=1`, the choice on the dates screen and counts in the panel: built and tested. **Nothing is sent.** The only adapter marks a message as staged, until there is a mail account. The phone apps do not show the choice |
| Reminders in a calendar and in the open web app | Built and tested: a file to download, a private address that only its hash is kept of, a line on Home and browser notices. The file was not tried in Google, Apple or Outlook calendars. Not in the demo |
| Reminders on the phones | Each phone sets its own notices, with the duty and its date and no amount. The part that decides has tests. The Android tests were run with stand-ins for its libraries. **GitHub has not built the apps with it yet, and no phone has shown one** |
| Text-message code limits | Logic built and tested. **No SMS provider, no code sign-in** |
| Regions | One database with a region on every row, and a region in every storage path. **Separate regional deployments are a design, not built** |
| iPhone app: sign-up, pages, locking, ledger, set-aside, dates, accountant | The logic is built and tested with Swift 6 on Linux. GitHub builds the screens on a Mac for every change and walks through them on a simulated iPhone, in both languages: [pictures](design/screenshots/iphone). **It has not run on a real iPhone**, so the camera is untried |
| Android app: the same, for a freelancer and an accountant | Real. Built on every change, and run on an emulator with the sample and with the API. Not on a real phone, and in no store |
| StoreKit | **Stub.** No product, no price, no billing |
| Accountant access, checks and questions | Built and tested |
| Suggestions from the rule files, each with its source | Built and tested on the web. Written for both phones, and GitHub has not built that yet. Not in the demo |
| Asking for an accountant, and signatures on rule files | Built and tested, with staged accountants. **Nobody real is listed, and no file is signed.** The app sends nothing: the code is passed on by hand. Written for both phones, and GitHub has not built that yet |
| Audit history, chained by hash | Built and tested. It cannot see events cut off its end without a copy of the last hash |
| Admin panel, with countries, requests and accountants | Built and tested. **No second factor yet** |
| Exchange rates | Typed by the person, or taken from an offer with its source and day, from the European Central Bank or the US Treasury. The server and the web have it, tested with samples. **The feeds were not yet fetched by the server on a real network**, and the phones still type. The demo has **samples**, marked as such on every entry |
| Tax rates | From sourced files. The United Kingdom, the United Arab Emirates, Ireland, Nigeria, Singapore, South Africa, Norway and Malta `official`. Egypt, the United States, Saudi Arabia, Germany, Kuwait, Qatar, Oman, Morocco, India, the Philippines, Canada, Australia, Spain, France, Italy, the Netherlands, Poland, Portugal, Kenya, Brazil, New Zealand, Malaysia, Romania, Ukraine, Mexico, Indonesia, Tunisia, Pakistan, Austria, Estonia, Greece, Czechia, Tanzania, Uganda, Ghana, Vietnam and Sri Lanka `estimate`. The other 198 countries `basic`: a ledger, no tax figure and no dates. **No accountant has checked any of them** |
| Countries and currencies | Sign-up in 243 countries and territories, entries in 155 currencies. The demo page has three countries. The phone apps take the same list from the server. Their new screens are written and checked in parts, and GitHub has not built them yet |
| A percentage of your own, and a choice between ways of counting | Built and tested, on the web and in the demo. Written for both phones, with tests of the logic |

## Sample data

`npm run seed:demo` fills the local database with three invented freelancers, an accountant for each and a team of two. It prints their addresses and the one password they share. Then `npm start` and sign in.

| Country | Freelancer | Accountant | What is there |
|---|---|---|---|
| Egypt | Nour, in Arabic | Hala | Dollars and euros turned into Egyptian pounds. An Arabic statement, a receipt whose date could not be read, a page with dates that can be read two ways |
| UK | Robin | Morgan | Pounds, dollars and euros. A receipt too blurred to read, a statement with an order hidden in it |
| US | Casey | Avery | Euros, pounds, yen and Kuwaiti dinars beside dollars. A page with no currency, a receipt with an order hidden in it |

About 40 entries are locked, and 13 lines wait for a person. One amount was corrected, and each accountant has checked two entries and asked about one. The data goes in through the same routes that people use, so the history and the rules are real.
