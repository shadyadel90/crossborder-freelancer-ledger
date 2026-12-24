# Keepside design system

This contract describes the screens on `main`. Token values live in `packages/ui/src/styles.css`. This pull request does not edit that file, `apps/demo/src/index.html`, `apps/demo/src/main.ts`, or `apps/web/src/web.css`, so [PR 45](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/45) can land on its own.

Working notes: [design](../docs/design.md), [design notes](../docs/design/README.md), [designer handoff](../docs/handoff/design.md).

## The carbon-copy contract

The world is a duplicate receipt book.

| Look | Meaning |
|---|---|
| Carbon-copy blue (`--carbon`, `--carbon-wash`) | Copied and not checked. Also links, the main button, the first tax part |
| Confirmed ink (`--ink` on `--sheet`) | A person confirmed the figure. Only ink reaches the ledger |
| Soft ink (`--soft`) | Secondary labels |
| Stop (`--stop`) | Failure, or a figure marked illustrative |

On `main`, `--ink` is near-black in light theme (`#1b2022`) and near-white in dark theme. [PR 45](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/45) proposes a warmer charcoal ink and related polish. Until that pull request merges, the source of the values is the current `styles.css`. The meaning does not change: blue is unchecked, ink is confirmed. A word or an icon always says the state as well as the colour.

A blue amount in a field, slip or list is a proposal. After confirm and lock, the same amount is drawn in ink.

## Tokens on main

| Token | Role |
|---|---|
| `--desk` | Page ground |
| `--sheet` | Paper |
| `--ink` | Confirmed text |
| `--soft` | Secondary text |
| `--rule` / `--edge` | Lines and control borders |
| `--carbon` / `--carbon-wash` / `--press` | Unchecked copy and primary action |
| `--stop` / `--stop-wash` | Error and illustrative marks |
| `--good` | Settled positive state |
| `--tax0` / `--tax1` | Set-aside strip parts |
| `--sans` | IBM Plex Sans and IBM Plex Sans Arabic |

Use the token name, never a raw hex, in new screen work. Light and dark both come from `light-dark()` and `data-theme`.

## Type, figures, targets

- Body 16px, line height 1.55. Arabic body line height 1.75. Arabic headings are not uppercased. Letter spacing stays 0.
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
