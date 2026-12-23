# Sprint 1

**23 December 2026. First commit 12:15 UTC, last one in the merge of this page.** One working session by one AI agent, directed by the project's owner. It is not several weeks of work, and the commit times show that.

**Goal.** A runnable ledger that a visitor can try in Arabic and English, with an honest measure of how well it reads.

| Time | Story | State |
|---|---|---|
| 12:15 | Money, rates, rule packs, set-aside, calendar and ledger rules, with tests | Done |
| 12:15 | Tables with row security, person-only locking, isolation tests on a real PostgreSQL | Done |
| 12:24 | Gateway, two provider adapters, offline mock, upload checks | Done. Adapters never called live |
| 12:25 | Sixteen development documents (a seventeenth at 12:29) and fourteen blind ones, eleven safety rules | Done. 7 of 14 blind documents fully right |
| 12:29 | Server that needs a person to confirm | Done |
| 12:43 | Interactive demo for three countries, Arabic and English | Done |
| 12:43 | iPhone capture and a StoreKit stub | Written, **not compiled**. Carried over |
| 12:50 | Website and overview, asked for during the sprint | Done. AI review, 12 findings settled at 12:55 |
| 13:04 | Design frames, canvas and Stitch prompts, asked for during the sprint | Done |
| 13:06 | Decision records, test plan, handoffs, runbook, package notes | Done |

## Review

What a visitor can do: open the website, confirm one line there, enter a country's dashboard, read a document, see how it was read, confirm, lock, and watch the dashboard change.

## Looking back

- **Kept:** tests against a real database found a problem that a fake one would have hidden: the order in which triggers run.
- **Kept:** a review by a separate AI agent. It found a path that counted the same income twice, on code whose tests all passed.
- **To change:** the first seven commits went straight to `main` with no review. From the website on, each piece of work has a branch and a record. The design canvas had a record and no review.
- **To change:** several tests checked a label and not the result. The AI reviewer proved it by breaking the code on purpose. New tests are tried that way before they count.
