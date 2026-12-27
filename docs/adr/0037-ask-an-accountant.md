# 0037 Ask an accountant, and never invent one

**Status** accepted, 27 December 2026. Builds on [0015](0015-a-second-person-checks.md) and [0017](0017-an-admin-panel-without-a-way-in.md).

## Context

The owner wants the person connected to a real accountant. We have none yet, and a list of invented names would mislead.

## Decision

A person writes a question. It goes to the team as a request with country, language, tax year and the words the person wrote. No amount goes with it unless the person writes one.

The team keeps a list of accountants: name, country, licence number, who issued it and who on the team checked it and when. The team matches a request to one of them. The person sees the name and licence, and decides. If they agree, the app makes the invitation code that already exists, and the accountant comes in as a reader who can check entries and ask. The person can end that access at any time.

The same list is where a signature on a rule pack comes from. A signature names the accountant, the pack, its version and the day. Only then does the word "reviewed" show, and a new version starts without it.

Without a real accountant for a country, the person is told that nobody is there yet, and the request waits. Sample data names its accountants "Sample accountant" and shows that mark on screen.

## Turned down

- **A public directory.** Who may offer tax advice differs in each country, and we have nobody to list.
- **A marketplace with payment.** Money and contracts are not decided.

## What it costs

People on the team have to find and check accountants. In some countries a law may limit this, and the owner should ask first.
