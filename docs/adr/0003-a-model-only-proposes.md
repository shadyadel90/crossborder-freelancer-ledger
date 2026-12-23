# 0003 A model proposes and a person decides

**Status** accepted, 23 December 2026.

## Context

Statements are messy, and a language model reads them well but not always. A page can also carry text that tells a model what to do.

## Decision

A model may copy text into a proposal and nothing else. Confirming, storing a rate, locking and every sum are closed to it in four places: the schema of its reply, the domain code, the server and the database role.

## Turned down

- **Accept a line on its own above a confidence score.** A reader can be sure and wrong. The offline one gave twelve wrong fields on the blind set.
- **Let the model work out the tax.** The result could not be repeated or explained.
- **Rely on the instruction filter.** It knows common patterns and will miss others. It warns, it does not protect.

## What it costs

A person has to look at every line. That is slower than automatic import, and it is the product's promise.
