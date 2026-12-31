# Handoff

For whoever carries on.

1. Read [progress](../progress.md), then [sprints](sprints.md). Take the first line that is not on `main`.
2. One pull request at a time. Merge when every check is green, and never before.
3. A new country: copy the newest file in `packages/domain/rules`, read the authority's pages, fill it in, make at least two worked examples by hand, run `npm test`. If a source cannot be read, use a lower level. Never fill a gap from memory. Hungary and Israel miss only one or two parts, so start there. When a law changed during the year, look for the newest decree: Vietnam's limit doubled in April 2026.
4. A changed law: a new version in a new file. The old one goes to `rules/kept`.
5. Leave these alone: `ios/look-1` until pull request 52 is merged, and branches of the security review.
6. A correction has no key. After a lost answer both apps look in the ledger for the entry that replaced the old one. They look through the whole list, and also before they remove an entry as the same payment.
7. The phones show the published rate too. No walk on an emulator or a simulator sees it, because no test may ask an outside address. Look at it once by hand in both languages, with a server that has rates.
8. The feeds were never fetched by this code on a real network. Look at the `rates` lines in the log after the first start on a host.
9. No em dashes, no invented numbers, and everything staged says so.

## Needs the owner

| What | Why |
|---|---|
| A host for the server and database | Nobody can sign up until then. Steps in the [runbook](../runbook.md) |
| An email sender | Reminders by email stay staged |
| Apple and Google developer accounts | For the stores |
| Accountants | Names, licences, and a legal check on listing them in each country |
