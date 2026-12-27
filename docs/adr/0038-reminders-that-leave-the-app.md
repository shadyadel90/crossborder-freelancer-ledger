# 0038 Reminders that leave the app

**Status** accepted, 27 December 2026.

## Context

The dates are on screen and nothing is sent. The owner wants reminders on phone, web, email and calendar. Email and push need accounts that only the owner can open.

## Decision

In this order, because the first two need no account:

1. **Calendar.** A file to download, and a private address that Google, Apple and Outlook calendars can follow. The address holds a random secret, only its hash is kept, and the person can end it.
2. **On the phone.** The app sets the notices on the phone itself, from the dates it has.
3. **In the web app.** What is due soon shows on Home, and the browser can show a notice while the app is open.
4. **Email.** An outbox in the database, sent by one adapter. Without mail settings each message stays in the outbox as "staged", and the panel says that nothing leaves.
5. **Web push.** The same outbox, once keys are set.

A person chooses the ways and how many days ahead. Every way starts off. A reminder holds the name of the duty and its date, never an amount. It goes out once: the outbox has one row for each person, date, way and day.

## Turned down

- **A push service first.** Needs an Apple and a Google account, and a store app.
- **Text messages.** They cost money for each one.

## What it costs

A calendar decides itself how often it looks at the address, so a changed date can be late there.
