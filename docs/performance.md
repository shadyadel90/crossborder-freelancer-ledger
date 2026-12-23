# How fast the database answers

Measured on 23 December 2026 with `npm run bench`, on a cloud machine with four 2.3 GHz processors, PostgreSQL 16 with its default settings. All rows are synthetic. There has never been a real user, so this is not traffic.

One workspace has 2,000 pages, 20,000 lines read and 15,000 entries. Forty smaller workspaces sit beside it with 700 entries each. The times cover the server and the database, one request at a time, without a network. Median of 15 runs, in milliseconds.

| Route | Before | After |
|---|---|---|
| Overview | 1,164 | 37 |
| Pages, first 50 | 816 | 2.5 |
| Ledger, first page | 171 | 4.6 |
| Ledger, page 101 | 150 | 4.5 |
| Set-aside | 63 | 6.8 |
| CSV of the whole ledger | 450 | 329 |
| History, first page | 1.9 | 2.0 |
| One page | 3.8 | 3.3 |

## What was slow, and why

1. **Row security missed an index.** The scope check compared a `char(2)` column with text, so the country in every index was skipped. Comparing the same type fixed it for every query at once.
2. **The date of an entry was in another table.** Every list and every total joined all confirmations before it could sort or filter. An entry now carries its date, direction, amount and currency. Triggers copy them from the confirmation, and neither row ever changes, so they cannot drift.
3. **The list of pages opened every reading.** Each page now keeps the id of its newest reading, how many lines it had and how many are done.
4. **The overview unpacked every line ever read, twice.** It now opens only pages with a line that still waits, through a partial index.

## What keeps it so

`apps/api/test/speed.test.ts` runs on every pull request. It fills a small workspace next to one ten times larger, takes the SQL the routes send, and puts it to `EXPLAIN ANALYZE`. It fails when a list reads more than one screen of rows, or when a screen walks through a whole table to find its own. It counts rows and never times anything, so a slow machine cannot fail it.

## Not measured

Many people at once, a slow disk, or a table that does not fit in memory. The CSV holds the whole ledger in memory and would need to be streamed for someone with hundreds of thousands of entries.
