# Keepside design system

This contract describes the screens of this version. Token values live in `packages/ui/src/styles.css`.

Working notes: [design](../docs/design.md), [design notes](../docs/design/README.md), [designer handoff](../docs/handoff/design.md).

## The contract of look 1

One calm ground, white cards, one slate button. No shadow, no gradient, no border. A screen says one thing in large type, has one filled button, and under it at most one quiet line of text.

| Look | Meaning |
|---|---|
| Ink (`--ink`) | Figures and words |
| Soft ink (`--soft`) | What explains a figure, and its decimals |
| Slate (`--press`) | The one main button |
| Warm grey (`--warn` on `--warn-fill`) | Something failed, is missing, or cannot be undone. Never red |

A line that nobody has checked is shown alone, with "That's right" and "Edit" under it and its page beside or below. After that it shows what it becomes in the ledger, with "Put in the ledger". Once it is there it carries a lock and the words "In the ledger". The words and the buttons say the state. No colour has to be learned.

## Tokens

| Token | Light | Role |
|---|---|---|
| `--ground` | #f5f7f8 | The page |
| `--sheet` | #ffffff | Cards, fields |
| `--ink` / `--soft` | #2f3a42 / #66727a | Text, quiet text |
| `--fill` | #e8edf0 | Soft fill: side buttons, the check square, the open place on Android |
| `--rule` | #e9edef | The line between two rows |
| `--press` | #587689 | The main button |
| `--link` | #4f6c7f | Links. A shade darker than the button, so that it reads at 4.5 to 1 on the page |
| `--warn` / `--warn-fill` | #7a6440 / #f3eee4 | A problem |
| `--mark` / `--faint` | #587689 / #c3cfd6 | Bars and small marks |
| `--r` / `--r-in` | 7 / 5 | The corner, and the corner inside a card |
| `--tall` / `--touch` | 52 / 44 | Button and smallest target. 56 and 48 on Android |
| `--side` / `--column` | 24 / 430 | Margin on a phone, width of the column on a computer |

Use the token name, never a raw hex, in new screen work. Light and dark both come from `light-dark()` and `data-theme`.

## Type, figures, targets

- Title 28, body 17, rows and labels 16, small 14, bar labels 13. The figure of a screen is 52 and shrinks with a narrow phone. Two weights, 400 and 500. Line height 1.4 for titles and 1.6 for text.
- Decimals of the large figure are half its size, in the quiet colour. They stay part of the number for a screen reader.
- Amounts use `tabular-nums lining-nums`. Western digits in Arabic, so figures sit beside currency codes.
- Text contrast at least 4.5 to 1. Text at least 13. Controls at least 44 high.
- Focus is a 3px `--mark` outline.
- A new screen fades in with an 8px rise in 240 ms, and not at all where a person asked for less motion.

## RTL and bidi

- Layout uses logical properties (`margin-inline`, `padding-inline`, `inset-inline`, `text-align: start`). Physical `left` / `right` / `ml` / `mr` are out of contract for new work.
- `dir="rtl"` on Arabic. Directional icons (arrows, chevrons) flip with `.flip`. Logos, search, ticks, clocks and chart axes do not flip.
- Amounts, currency codes, emails, ids and file hashes stay in an LTR isolate (`ltr` / `<bdi>`), including inside Arabic sentences.
- Mixed Arabic and Latin lines keep one family weight: Plex with Plex Arabic.

## Surfaces

| Surface | Who | Screens |
|---|---|---|
| Website and demo | Anyone | Product page, dashboard, working screens, four async states |
| Workspace | Owner or viewer | Home, statements, confirm, ledger, what the figure is made of, dates, history, account |
| Admin | Staff | Numbers, people, team, changes, own password |

Every tax screen shows the disclaimer word for word. Labels `sample`, `illustrative` and `offline mock` stay beside the figure they qualify.

## Four async states

Loading, empty, error and offline each have a screen in both languages. A lost connection keeps typed work. A window opened for another person writes nothing ([ADR 0023](../docs/adr/0023-what-ends-when-someone-leaves.md)).

## Checks

`npm run test:e2e`, `npm run demo:walk` and `npm run demo:audit` measure contrast, target size, keyboard use and both languages. Screen-reader use is still open. See [test plan](../docs/test-plan.md).
