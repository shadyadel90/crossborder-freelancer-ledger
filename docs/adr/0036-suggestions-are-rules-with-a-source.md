# 0036 Suggestions are rules with a source

**Status** accepted, 27 December 2026.

## Context

The owner wants first suggestions before a person reaches an accountant. A suggestion from a language model could be wrong, and nobody could say why it appeared.

## Decision

A suggestion is a line in the country's file: a condition the engine can test on the person's own totals, one or two sentences in our words, and the official page it rests on. Examples: turnover near a registration limit, a simplified system that may fit, a date to register by.

Each one says "general information, not advice", shows its source, and ends in one of two steps: read the source, or ask an accountant. A person can put one away, and it stays away for that tax year. When a law depends on something the app does not know, the suggestion asks it as a question and does not assume the answer.

The model is not used here at all.

## Turned down

- **Let the model advise.** [0003](0003-a-model-only-proposes.md) says a model proposes fields and decides nothing.
- **"You will save this much".** The app does not know enough to promise it.

## What it costs

Fewer suggestions, and work for each country.
