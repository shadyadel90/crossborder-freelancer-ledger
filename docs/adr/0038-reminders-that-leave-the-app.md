# 0038 Reminders that leave the app

**Status** accepted, 27 December 2026. The second way is written for both phones since 29 December 2026. The fourth is prepared since the same day and sends nothing: there is no mail account.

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

## How the phones do it

- The part that decides is plain code with tests: the dates, the days ahead, the language and the time go in, and a list of notices comes out. The nearest 60 are set, because iOS keeps 64.
- One notice for each date, at 9 in the morning on the clock of the phone. When the chosen day is already behind, it comes the next morning, if that is not after the date. Android can be some minutes late, because an exact alarm needs a permission of its own.
- The switch is kept on the phone and the days ahead on the server. The phone asks for permission only when the switch is turned on. Signing out or closing the account takes every notice away and turns the switch off, so the next person starts with it off.
- The notices are set again when the app opens, when the dates are loaded, and when the days or the language change. Android sets them again after a restart too.

## How email is prepared

- `outbox` has one row for each person, way, duty, tax year, date and number of days. It holds no address and no text. Both are made from the account and the rule file when it is sent.
- One job each hour adds the dates inside the days a person chose, by the clock of their country, and hands what waits to one adapter. The database gives a row to one server only.
- A try is counted before the message is handed over, three at most. A message can so come twice after a crash, and never without end.
- Switching email off, choosing other days, a hold or leaving drops what waits. Someone already told of a date is not told again for choosing more days.
- A row that was staged stays staged. An account that comes later does not send old messages.

## Turned down

- **A push service first.** Needs an Apple and a Google account, and a store app.
- **Text messages.** They cost money for each one.

## What it costs

A phone that has not opened the app for months has only the dates it knew then.

A calendar decides itself how often it looks at the address, so a changed date can be late there.
