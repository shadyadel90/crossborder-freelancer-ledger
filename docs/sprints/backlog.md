# Backlog

In order. Each story is done when its conditions hold and a test or a recorded check shows it. Sizes are relative: S, M, L. There are no dates, because nobody has agreed any.

## Next

| Story | Done when | Size |
|---|---|---|
| Build the iPhone app on a Mac | The app builds in Xcode 16 and runs on a simulator. The list in the [handoff](../handoff/iphone.md) is walked through, and each screen is compared with its [drawing](../design/iphone). A photo taken with no network is uploaded once the network returns, and only once | M |
| Call a real model | Both adapters read all 31 documents with a key from the environment. The report names model, date, cost and latency, next to the mock's scores. All eleven safety rules still hold | M |
| Put the demo online | The owner has signed in at a host and run the one command in the [runbook](../runbook.md#put-the-demo-online). The page opens on a phone in both languages, and the browser shows that nothing is sent | S |
| Try a screen reader | Reading, confirming and locking a line works in VoiceOver in both languages, from the keyboard. Problems found are listed and fixed | S |
| Watch five freelancers use it | Five people who are paid in another currency take a page to the ledger, on invented data, without help. What stopped them is written down | M |

## Later

| Story | Done when | Size |
|---|---|---|
| A rule pack an accountant has checked | A licensed accountant in one country has signed off bands, dates and wording. The pack says who and when, and drops the illustration mark. The disclaimer stays | L |
| A second factor for the team | Nobody opens the admin panel with a password alone. Losing the second factor has a way back that another admin approves | M |
| Backups, and a restore that was tried | A copy each day in the workspace's own region. A restore onto an empty server is timed, and `npm run audit:verify` passes on it | M |
| A rate source | A person chooses the source for each entry from those the tax authority accepts. The entry stores the source and its date. With no source the entry waits | M |
| Regions kept apart | A workspace's rows and files sit in a database and a bucket in its own region. A test proves that the other region cannot read them | L |
| Edit a rule pack in the app | A proposal only. Needs a decision on who may change a rule and how an old year keeps the old pack | L |
| Reminders that are sent | One channel sends for real to a test device, within the spending cap. A person can turn it off | M |
| Prove who owns an email | A new address is confirmed before it can be used to sign in. Needs a way to send mail | M |
| The rest of the web on the phone | History, the people with access and a new recovery code open in the iPhone app too | M |
| A load test | A hundred people at once, on one named machine, with the slowest answers written down | S |

## Done

What left this list is in [sprint 1](sprint-1.md) and [sprint 2](sprint-2.md).

## Not planned

Bank connections, filing a return, and payments. Each needs a licence or an agreement this project does not have.
