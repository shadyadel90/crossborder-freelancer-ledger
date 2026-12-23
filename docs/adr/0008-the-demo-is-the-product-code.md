# 0008 The demo page runs the product's own code

**Status** accepted, 23 December 2026.

## Context

A demo with invented screens proves nothing, and a hosted one needs a server, accounts and money.

## Decision

One HTML file carries the domain engine, the gateway, the offline mock and the rule checks, minified from the same source. The website, the dashboard and the flow all use them. Text of PDFs and photos is extracted when the page is built.

## Turned down

- **A clickable mock-up.** It would agree with the text on the website whether or not the code does.
- **A hosted server.** Costs money, needs accounts, and invites people to upload real statements.

## What it costs

Nothing is stored: a reload starts over. The database and server rules are shown by their tests, not by the page.
