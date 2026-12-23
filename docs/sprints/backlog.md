# Backlog

In order. Each story is done when its conditions hold and a test or a recorded check shows it. Sizes are relative: S, M, L. There are no dates, because nobody has agreed any.

## Next: Sprint 2, meet the real world

| Story | Done when | Size |
|---|---|---|
| Call a real model | Both adapters read all 31 documents with a key from the environment. The report names model, date, cost and latency, next to the mock's scores. All eleven safety rules still hold | M |
| Build the iPhone app on a Mac | The app builds in Xcode 16 and runs on a simulator. The list in the [handoff](../handoff/iphone.md) is walked through. A photo taken with no network is uploaded once the network returns, and only once | M |
| Run the checks for every pull request | Type check, unit tests, database tests, evals and the page walk run on the hosted repository, and a failure shows on the pull request. Blocking the merge is not part of it, because a free plan may not enforce that. Stays within a free plan. Written on `ci/checks-on-pull-requests`: done once a run on GitHub is green | S |
| Try a screen reader | Reading, confirming and locking a line works in VoiceOver in both languages, from the keyboard. Problems found are listed and fixed | S |

## Later

| Story | Done when | Size |
|---|---|---|
| A rule pack an accountant has checked | A licensed accountant in one country has signed off bands, dates and wording. The pack says who and when, and drops the illustration mark. The disclaimer stays | L |
| A rate source | A person chooses the source for each entry from those the tax authority accepts. The entry stores the source and its date. With no source the entry waits | M |
| A reason for a changed rate | A correction with another rate for the same currency and day is refused without a reason. The reason is stored and shown. Tested in the database | S |
| Accounts | Sign-up, password reset and a limit on sign-in attempts. Tests cover guessing and reuse of a reset link | M |
| Regions kept apart | A workspace's rows and files sit in a database and a bucket in its own region. A test proves that the other region cannot read them | L |
| Edit a rule pack in the app | A proposal only. Needs a decision on who may change a rule and how an old year keeps the old pack | L |
| Reminders that are sent | One channel sends for real to a test device, within the spending cap. A person can turn it off | M |

## Not planned

Bank connections, filing a return, and payments. Each needs a licence or an agreement this project does not have.
