# 0025 Ask before the same payment counts twice

**Status** accepted, 27 December 2026.

## Context

Receipts, payouts and statements are read, and one payment often appears on two of them. The same file is refused and the same page is not read again, but the same payment on two pages is locked twice without a word. The figure to keep aside is then wrong.

## Decision

Before a lock, the server looks for entries that count and look like the same payment, by direction, amount, day and kind of page. When it finds one it asks, with both side by side. The person says it is the same, and nothing is added, or that it is another payment, and that answer is kept with the entry. A lock without an answer is refused. The server never decides by itself.

## Turned down

- **Refuse a match.** Two equal payments in a month are normal.
- **Merge the two.** A program would decide what is true.
- **Only a warning.** Nothing would show later that a person had looked.

## What it costs

One more question on some lines. The limits (45 days, 3 days, 3 percent) are guesses to be tuned. A payment split in parts is not found.

## Added on 30 December 2026, when it was built

- **When it asks.** Same direction, not from the same page, and one of these: the same amount in the same currency within 45 days when the kind of page differs, or within 3 days when it is one kind; or two currencies and two kinds of page, within 45 days, with home amounts at most 3 percent of the larger one apart. An entry typed by hand is a kind of its own. At most three entries are shown, nearest day first.
- **Same payment.** Nothing is added. A line of a page is closed as a repeat of that entry in `payment_repeats`, and the history says so. A closed line stays closed: if the entry is removed later, the payment is typed by hand.
- **Another payment.** The entry keeps the ids of the entries that were shown, in `not_same`. Who answered and when are the person and the time of the entry. Entries locked before this were never asked about.
- **The database holds the rule too.** It works the match out again and refuses an entry without an answer. Entries of one workspace are written one at a time, so two at the same moment cannot miss each other.
- **Corrections are checked as well.** The entry being corrected is not a repeat of itself, and a pair that was answered once is not asked about again.
- **The phone apps do not know the question yet.** Their requests stay as they are. A lock that needs an answer gets 409 `SAME_PAYMENT` with a text that says to open the web app. Nothing is saved, the line keeps waiting, and the other lines go on. An app that is installed already has no words for this code and shows its general error, until it has the question itself.
- **Android and the iPhone ask since 31 December 2026.** They show the entries from the refusal and send the answer. An older app still shows the text or its general error.
- **The demo does not ask.** It has no server and its page is at its size limit.
