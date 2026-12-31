# Database

Migrations, row security and the one way to open a scoped transaction.

`withScope(pool, scope, actor, work)` sets tenant, region, country and actor for one transaction. The one exception is `findLogin`, which turns the hash of an email into a workspace. With no scope set, every table with a tenant reads as empty.

`001` makes the tables, `002` the triggers that keep entries fixed and need a person, `003` the policies, `004` accounts and the count of sign-in tries, `005` the rules that keep a page from being counted twice, `006` the accountant, `007` the chain of the history, `008` the admin panel, `009` the columns and indexes that keep lists fast, `010` deleting on time, `011` the way a good sign-in takes its try back, `012` a mark in the staff log when the panel looks at people, numbers, the team or the log, `013` corrections of every field and voids, `014` every country and currency, what a person chose for their tax, and the rules noted for each tax year. `015` suggestions put away, accountants, their signatures and the requests to them, `017` reminders and calendar addresses. `018` lets the server see which of these have run. `019` the outbox for reminders by email. `020` the question before one payment counts twice, and the lines closed as repeats. `make-countries.ts` prints the inserts of `014` from the files in `packages/domain/rules`. Add a new file for a change, and `npm run db:prepare` applies it. Four roles use the tables and none owns one: `ledger_app` works for people, `ledger_extractor` can read documents, store model output and count usage, `ledger_admin` sees people and no money, `ledger_keeper` sees only pages past their date, and moves the outbox through its functions.

**Check it:** `npm run db:local && npm run test:db`
