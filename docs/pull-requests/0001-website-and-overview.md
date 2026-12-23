# 0001 Website and overview

**Branch** `feature/website-and-dashboard` into `main`. **Merged** 23 December 2026.

**What.** A product website as the way in, with one real line to confirm on the page itself. An overview for each country: set-aside, lines that wait, income by currency, latest conversions, next dates.

**Why.** The demo opened in the middle of a form. A visitor could not tell what it was for, and a freelancer had no home screen.

**How it was tested.** Type check. 91 unit tests, 7 of them new. A browser walk through the website, the overview and every other screen in three countries. Contrast, text size and target size on all screens, light and dark. Looked at in Arabic and English on phone and desktop.

**Risk.** The page is 630 KB, most of it fonts. The overview adds no new arithmetic: it sums amounts the ledger has already converted.

## AI review

Twelve findings, all settled in `6b70a81`.

| # | Finding | Settled |
|---|---|---|
| 1 | A page with a locked line could be read again. Its lines came back as waiting, and locking them counted the income twice | Such a page is not read again. Test added |
| 2 | Next dates left out who each date applies to | The condition is shown on the row |
| 3 | The website said both scores came from the offline stand-in. The safety rules are checked with other test programs | Reworded in both languages |
| 4 | Four deliberate mistakes in the income code passed every test | Tests added for 5 and 6 April, a correction, another year, money out, every currency |
| 5 | Keyboard focus was lost after moving to another view | Focus goes to the new title, or to the opened entry |
| 6 | A page nobody could read vanished from the overview | Shown with a warning |
| 7 | The month of a waiting line could only be seen by hovering | Added to the table of figures |
| 8 | A date in early April of the next UK year was labelled March | Marks for future dates are left out, since such a line is refused anyway |
| 9 | "Your ledger" filled before the line was locked | It says "What it would add" until then |
| 10 | Changing language at the same instant as starting again could fail | The language is held while the specimen loads |
| 11 | README was out of date | Updated |
| 12 | Three currencies on offer had no sample rate (already on `main`) | Rates added. A test covers every currency in every country |

The reviewer did not check the dark theme, contrast, a real screen reader or the database tests. The author checked the dark theme and contrast. **No screen reader has been tried.**
