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
