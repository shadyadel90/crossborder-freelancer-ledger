# 3ala Ganb design system

This contract describes the screens of this version. Token values live in `packages/ui/src/styles.css`.

Working notes: [design](../docs/design.md), [design notes](../docs/design/README.md), [designer handoff](../docs/handoff/design.md).

## The quiet-paper contract

One near-white ground, one slate blue, one piece of glass. A screen says one thing in large type and offers one main action.

| Look | Meaning |
|---|---|
| Ink (`--ink`) | Figures and words |
| Soft ink (`--soft`) | What explains a figure |
| Slate blue (`--press`, `--carbon`) | The one main button, links, the first tax part |
| Stop (`--stop`) | Something failed, is missing, or cannot be undone |
| Glass (`--glass`) | The bar that moves you around, and nothing else |

A line that nobody has checked is shown alone, beside its page, with "That is right" and "Correct it" under it. After that it shows what it becomes in the ledger, with "Put in the ledger". Once it is there it carries a lock and the words "In the ledger". The words and the buttons say the state. No colour has to be learned.

## Tokens

| Token | Role |
|---|---|
| `--desk` / `--glow` | Page ground, and the light at its top |
| `--sheet` | Paper, fields |
| `--ink` / `--soft` | Text, secondary text |
| `--rule` / `--edge` | Lines between rows, borders of fields |
| `--carbon` / `--carbon-wash` / `--press` | Links and hover, quiet buttons, the main button |
| `--stop` / `--stop-wash` | Errors and what cannot be undone |
| `--good` | Settled positive state |
| `--tax0` / `--tax1` / `--yours` / `--spent` | Parts of the money bar |
| `--glass` / `--glass-on` / `--glass-edge` / `--shade` | The bar, its current place, its rim and its shadow |
| `--sans` | IBM Plex Sans and IBM Plex Sans Arabic |

Use the token name, never a raw hex, in new screen work. Light and dark both come from `light-dark()` and `data-theme`.

## Type, figures, targets

- Body 17px on a computer and 16px on a phone, line height 1.5, Arabic 1.7. The figure of a screen is 84px, 50px on a phone, weight 400. Two weights, 400 and 500.
- Latin figures are set tight. Arabic letters are never spaced or tightened.
- Amounts use `tabular-nums lining-nums`. Western digits in Arabic, so figures sit beside currency codes.
- Text contrast at least 4.5 to 1. Body text at least 13. Controls at least 44 high.
- Focus is a 3px `--carbon` outline.

## RTL and bidi

- Layout uses logical properties (`margin-inline`, `padding-inline`, `inset-inline`, `text-align: start`). Physical `left` / `right` / `ml` / `mr` are out of contract for new work.
- `dir="rtl"` on Arabic. Directional icons (arrows, chevrons) flip with `.flip`. Logos, search, ticks, clocks and chart axes do not flip.
- Amounts, currency codes, emails, ids and file hashes stay in an LTR isolate (`ltr` / `<bdi>`), including inside Arabic sentences.
- Mixed Arabic and Latin lines keep one family weight: Plex with Plex Arabic.

## Surfaces

| Surface | Who | Screens |
|---|---|---|
| Website and demo | Anyone | Product page, dashboard, working screens, four async states |
| Workspace | Owner or viewer | Overview, documents, confirm, ledger, set-aside, dates, history, account |
| Admin | Staff | Numbers, people, team, changes, own password |

Every tax screen shows the disclaimer word for word. Labels `sample`, `illustrative` and `offline mock` stay beside the figure they qualify.

## Four async states

Loading, empty, error and offline each have a screen in both languages. A lost connection keeps typed work. A window opened for another person writes nothing ([ADR 0023](../docs/adr/0023-what-ends-when-someone-leaves.md)).

## Checks

`npm run test:e2e`, `npm run demo:walk` and `npm run demo:audit` measure contrast, target size, keyboard use and both languages. Screen-reader use is still open. See [test plan](../docs/test-plan.md).
