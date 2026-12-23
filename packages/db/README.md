# Database

Migrations, row security and the one way to open a scoped transaction.

`withScope(pool, scope, actor, work)` sets tenant, region, country and actor for one transaction. The one exception is `findLogin`, which turns the hash of an email into a workspace. With no scope set, every table with a tenant reads as empty.

`001` makes the tables, `002` the triggers that keep entries fixed and need a person, `003` the policies, `004` accounts and the count of sign-in tries, `005` the rules that keep a page from being counted twice. Add a new file for a change. `ledger_app` works for people, and `ledger_extractor` can read documents, store model output and count usage.

**Check it:** `npm run db:local && npm run test:db`
