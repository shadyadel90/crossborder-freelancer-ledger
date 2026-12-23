# 0013 The web app and the demo share their screens

**Status** accepted, 23 December 2026. Follows [0008](0008-the-demo-is-the-product-code.md).

## Context

The demo already had every screen, in two languages, measured for contrast and size. The web app needs the same screens on real data. Copying them would give two places to fix each mistake.

## Decision

The screens moved to `packages/ui` as functions from a plain model to markup. The demo fills the models from memory and the web app from the server. Neither knows about the other.

The web app has no framework. It asks the server for each screen when it opens, draws it, and keeps only what a person typed and has not sent. The build is one script, one style sheet and the fonts, each named by its content.

Fastify serves these files itself, read once at start. The page may load scripts only from the same address, may not be put in a frame, and holds its session in a cookie that its own script cannot read.

## Turned down

- **React or a similar library.** The screens are short lists and forms. The library would be larger than the app and add packages to keep safe.
- **Keeping amounts as text in the browser.** The set-aside screen draws each tax band, so the browser runs the same rules in whole numbers. If its total ever differs from the server's, it shows an error and no figure.

## What it costs

A screen is drawn again as a whole after each action. The page puts back what was typed and where the cursor was, and tests cover that. A screen with hundreds of fields would need another way.
