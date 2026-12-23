# 0003 Working practice

**Branch** `docs/working-practice` into `main`. **Merged** 23 December 2026.

**What.** Nine decision records, the log of the first sprint, a backlog with conditions, a test plan that ties each money rule to its tests, a runbook, handoffs for a developer and a designer, a page for each package, and how work gets in. A page audit that was run by hand is now a command.

**Why.** Somebody else should be able to pick this up without asking.

**How it was tested.** Every command in the documents exists. A test breaks the build when the plan names a missing test, a link leads nowhere, or a package has no page. 94 unit tests and 50 database and API tests pass. The audit passes on every screen in light and dark.

**Risk.** Documents age. The three checks above catch part of that and not wrong sentences.

## AI review

A separate AI agent checked the claims against the code, the history and the reports. Fifteen findings, all settled.

| # | Finding | Settled |
|---|---|---|
| 1 | The sprint log gave an end time that had not come yet | Real commit times |
| 2 | "A correction keeps its rate" is true of the demo and not of the server | Said so in the decision, the test plan and the backlog |
| 3, 4, 5 | The runbook named a code that does not exist, a refusal the server words differently, and a stop command that fails | Corrected |
| 6, 7 | The full check needs a running database, and the page walk needs Linux | Said so |
| 8 | The sprint log read as if a person had reviewed the code | Labelled as an AI review |
| 9, 11, 14 | Four sentences claimed more than the code does | Narrowed |
| 10 | Steps were missing for adding a country, a currency or a language | Added |
| 12 | The rule for blue did not match the stylesheet | Reworded |
| 13 | There were sixteen development documents at that point, not seventeen | Corrected |
| 15 | Three loose phrases | Tightened |

It could not confirm two things from the repository: that the trigger order was found by a failing test, and the pixel comparison in record 0002. Both were seen during the work and left no trace in the history.
