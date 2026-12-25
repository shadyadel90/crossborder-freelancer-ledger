# 0024 The model does not see who, and its cost is held first

**Status** accepted, 26 December 2026. It adds to [0006](0006-a-small-gateway-of-our-own.md).

## Context

The gateway sent the whole text of a page to the provider, with the names and account numbers on it, and the reader needs neither. It also added the cost of a call only after the reply, so pages read at the same moment could all pass the daily limit.

## Decision

- **Hidden before the call.** People's names and account numbers become tags such as `[NAME A]`, and the real words go back into the proposal a person sees. The trace keeps the tags, so it shows what the provider saw. Amounts are still checked against the real page.
- **When in doubt, a name goes and an amount stays.** A name hidden for nothing comes back by itself. A hidden amount would be a lost line.
- **Held before the call.** An estimate that errs high is added in the same statement that checks the limit. The real cost takes its place afterwards. A failed call gives the money back, unless the provider counted it. A call that ran out of time stays counted as estimated, because it may still be billed.

## Turned down

- **A second model that finds names.** It would see the page too.
- **Hiding every word with a capital.** Business names help the reader, and Arabic has no capitals.
- **A column of its own for held money.** It would show what is held, for a new migration. A server that stops in the middle of a call leaves the estimate counted until the next day, which errs on the safe side.

## What it costs

A bare name, with no label, title, payee column or "from" and "to" beside it, still reaches the provider. Near the end of the daily budget a long page can be refused although its real cost would have fitted.
