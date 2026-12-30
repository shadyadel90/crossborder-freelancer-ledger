# Test plan

## What is tested where

| Level | What it proves | Command | Needs |
|---|---|---|---|
| Types | The packages agree with each other | `npx tsc` | Node |
| Unit | Rules, arithmetic, gateway, wording, demo state, that the tests named here exist, and that links between documents work | `npm test` | Node |
| Database and server | Isolation, person-only locking and the routes, on a real PostgreSQL through unprivileged roles | `npm run db:local && npm run test:db` | PostgreSQL 16 |
| Evals | How well documents are read, and eleven rules that must hold whatever a model answers | `npm run evals` | Tesseract |
| End to end | Thirteen journeys through the web app, the server and the database, one of them with the keyboard alone and four where things overlap: a slow answer, two windows, a lost connection, then axe-core and our own measurements on every screen, in both languages, on a computer and a phone, in light and dark, and magnified four times | `npm run db:local && npm run test:e2e` | PostgreSQL 16, Poppler, Tesseract, Linux |
| iPhone logic | Sessions, waiting pages, locking, wording and every answer of the server, without a phone | `swift test` in `mobile/ios/Ledger` | Swift 6 |
| Page walk | The website, the overview and every screen work in a browser in three countries | `npm run demo:build && npm run demo:walk` | Linux, Poppler, ImageMagick, Tesseract |
| Page audit | Contrast at least 4.5 to 1, text at least 13, controls at least 44 high, every field labelled, on every screen in light and dark | `npm run demo:audit` | The built page, Linux |

`npm run check` runs the first four, once `npm run db:local` has started the database. It rewrites the eval report. Run the last three after any change to `packages/ui`. They use a Chromium build that exists for Linux only.

**Passing** means every test and every safety rule. The reading score has no pass mark yet: it is a measurement. A lower blind score needs an explanation in the pull request.

**Synthetic data only.** No real statement, name or account goes into a fixture.

**Page size:** `npm run demo:build` fails when the page is over 600 KB. It is about 596 KB.

**When the image could have changed** GitHub also builds it, starts it with PostgreSQL, opens an account and checks that it is not root, in `.github/workflows/container.yml`.

**On every pull request** GitHub runs all seven levels from a clean install, as three jobs in `.github/workflows/checks.yml`. The offline reader is used, so the checks need no key.

## From money rule to test

The names are checked by a test, so a renamed test breaks the build until this table is right.

| Rule | Tests |
|---|---|
| Amounts are whole numbers of the smallest unit | "parses with the decimals each currency has", "decimal text survives a round trip in every currency", "amounts are grouped exactly, past what a float can hold" |
| An amount with too many decimals is refused, not rounded | "refuses extra decimals instead of rounding them away" |
| Rounding is half away from zero, once | "rounds half away from zero, on both sides", "the database and the domain engine convert to the same minor unit, 2,000 random cases" |
| Two currencies are never added | "will not add two currencies", "conversion refuses the wrong pair and a zero rate" |
| Parts equal the total | "allocated parts always add up, 5,000 random splits", "buckets equal the total, and total plus yours equals profit, 6,000 random years" |
| The set-aside follows the pack's bands | "UK demo pack, worked by hand", "Egypt demo pack, worked by hand", "US demo pack, worked by hand", "more profit never lowers the set-aside" |
| A loss sets nothing aside | "a loss sets aside nothing" |
| A rate stays with its entry | "a rate keeps the digits it was given", "locked entries and their evidence are never changed, even by the owner", and in the demo "a correction keeps the first rate and changes the total" |
| Only a person confirms and locks | "a model cannot confirm and cannot lock", "the model role cannot confirm, lock, store a rate or read people", "confirming and locking need a person, and the row must name that person", "locking needs every field from the person, not a pointer to what was read" |
| Nothing counts before it is confirmed | "nothing locks before confirmation", "read, confirm, preview, lock: the preview is what happens", "lock a line: the fields, the rate and the entry are stored together or not at all", "a waiting line leaves a mark and no amount, and locking it moves the income" |
| A second rate for the same currency and day says why | "a second rate for the same currency and day needs a reason, and keeps it", "two different rates arriving together cannot both pass without a reason" |
| A check comes from someone who did not lock the entry | "an entry is checked by someone who did not lock it, and the newest check counts", "the database refuses a check by the person who locked the entry, or in someone else's name" |
| An accountant reads and changes nothing | "the accountant reads the ledger and can change nothing in it", "an invitation lets one person in, once" |
| Locked entries never change, and a correction counts once | "locked entries and their evidence are never changed, even by the owner", "a correction is a new entry, once per entry, and only the newest counts", "a correction replaces the old amount in the income", "a correction takes any field, and asks for a rate when the day or the currency changes" |
| An entry that should not be there stops counting and stays in sight | "a voided entry stays with its reason, stops counting, and is neither corrected nor voided again", "a void needs the person who makes it, stays for good, and keeps the entry out of every total" |
| An amount the page does not show is blanked | "an amount is compared with the page as a value, not as digits", "a reply with the point in the wrong place is blanked, and the person is asked" |
| The same page is not counted twice | "a page with a locked line is not read again", "a page with a locked line is not read again, and an old reading cannot be used", "reading a page and locking its line at the same moment never counts the money twice", "upload: accepted, then refused as a duplicate, then allowed for someone else" |
| The tax year and the dates are right | "the UK tax year turns on 6 April", "the UK year opens on 6 April: the 5th is left out and the 6th is in the first month", "US 2026 dates match IRS Publication 509 for 2027, weekend move included", "UK tax year 2025 to 2026 matches the dates on GOV.UK", "US dates move past holidays, as they did in years that are over" |
| The history shows when it was changed | "an event that was changed is found, even with the rules switched off", "an event that was taken out is found", "an event that was hashed again after a change breaks the next one", "twenty steps at once still make one chain" |
| The history holds no names and invents no one | "no name, email or free text goes into an event", "an ordinary role cannot change, remove or invent an event" |
| Staff cannot see money, and only an admin changes anything | "the admin role cannot read a single amount, page or history, whatever the code does", "a freelancer's sign-in opens nothing in the admin panel", "support looks, and only an admin changes" |
| A new password ends every other session | "a recovery code works once, ends every session and gives a new code", "renewing one token many times at once gives one session, and none outlives a new password" |
| What is locked is what was shown | "typing while the check is on its way never locks a figure that was not shown", "an entry whose answer was lost is saved once, with the amount that was sent first" |
| Nobody writes into, or stays in, someone else's ledger | "a window that belongs to someone else writes nothing into this ledger", "when the owner closes the account, everyone they let in leaves and open invitations end", "no answer about a person may be kept by a browser" |
| Limits hold off the one who guesses, not the others | "behind a proxy, what the caller writes in the header changes nothing", "a full office can sign in, and wrong tries from its address still count" |
| A list costs the same however long it is | "no screen walks through another workspace to find its own rows", "the numbers a page keeps about itself match its readings and its entries", "an entry copies its date and amount from what was confirmed, whatever the caller sends" |
| A page goes when its time is up, and never before | "a page past its date loses its file, its text and its trace, and its entries stay", "a page cannot be deleted before its date, whatever the program asks", "a run that stopped after the file was gone is finished by the next one", "a run on the wrong folder deletes nothing and says so, and the right one still finds the page" |
| A private calendar address gives dates and nothing else | "a private calendar address holds the dates and their source, and no amount and no name", "a wrong address, an ended one and an old one get the same answer", "the secret of a calendar is in no log and no table, and closing the account ends it" |
| Nothing private reaches the log | "a whole visit, from sign-in to a locked line, writes nothing private to the log", "what looks private is taken out of a line, and ids stay", "an unexpected error is logged with its trace, and the caller learns nothing from it" |
| A server that cannot work says so | "healthy and ready are two questions, and the answer names the part that fails" |
| Tenants, regions and countries stay apart | "with no scope set, every table reads as empty", "guessing another tenant's ids finds nothing", "writing a row into another scope is refused", "another tenant or country cannot use these ids" |
| Every pack shows the disclaimer | "every pack carries the disclaimer word for word and says it is a demo", "the set-aside counts locked entries, adds up, and carries the disclaimer" |
| Costs are counted in whole micro-USD and limited | "cost is integer micro-USD, rounded up", "the daily limit is kept in the database and stops further calls", "parallel reads cannot pass the daily cost limit, and the real cost replaces the held one", "calls at the same moment share one limit in the database" |
| The model does not see who a page is about | "the model never sees a name or an account number, and the person gets them back", "the model never sees an email, a phone number, a profile link or a clear address, and the person gets them back", "a contact detail is found however it is written, and what stands beside it stays", "an amount, a date, a currency and a business are never hidden" |
| Text from a page or a person never becomes markup | "text from a page or a person never becomes markup" |
| What a person typed survives a lost connection | "without a connection nothing is lost, and nobody sees another person's page" |

## Known gaps

- No live model has been called.
- The iPhone app has not been on a real iPhone, and the camera cannot be tried on a simulated one.
- No screen reader has been tried. Contrast, text size and target size were measured on the built screens.
- No load test, and no test of backups or of a restore.
- The page walk runs in Chromium only.
