# 0034 The server sends the rules

**Status** accepted, 27 December 2026. Changes [0013](0013-one-set-of-screens.md) for one part: the packs.

## Context

The web app, the demo and both phones each held a copy of the packs or of their words. With every country that is hundreds of files in each, and the demo page has 4 KB left under its limit.

## Decision

Rule files are JSON and live in `packages/domain/rules`. The server reads them all when it starts and refuses to start if one is wrong. An app asks for the list of countries (code, currency, level) and for the pack of its own workspace, and gets the file as it is, with the words for its parts in English and Arabic. The demo page carries its three countries and the list of levels.

Country names come from the system's own list of names in each language, not from us.

## Turned down

- **Bundle everything.** Slow to open, and an old phone app would keep old rules.
- **Keys for every word.** Each new country would need a new version of each app.

## What it costs

A phone without a network cannot learn a new rule. It shows the last one it had, with its date.
