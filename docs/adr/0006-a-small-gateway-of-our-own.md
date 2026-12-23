# 0006 A small gateway of our own stands before the providers

**Status** accepted, 23 December 2026.

## Context

The reader needs a schema check, one repair, a second provider, limits, a cost meter and a trace that can be shown. It also has to run with no key at all.

## Decision

One gateway class does this around a provider interface with one method. There are two live adapters and an offline mock. Settings come from the environment. The mock is labelled as a mock wherever its results appear.

## Turned down

- **Call one provider's SDK from the server.** Failover, limits and the trace would be mixed into every call.
- **A hosted gateway product.** Another account and another place where statements pass through, for a few hundred lines of code.
- **Recorded replies in place of a mock.** They could not read a document a visitor edits on the page.

## What it costs

The gateway is ours to maintain. The live adapters have only met fake HTTP replies, so the first real call may show something new.
