# Design

- **Canvas**: [screens](https://claude.ai/artifact/RmQuhiTkLdjbHETFqTmmca). It shows the first look and has not been replaced since the change of 25 December. Website, dashboard, the flow from page to ledger, the other screens, and the foundations: colour, type, spacing, icons and component states. Arabic and English, phone and desktop. A page of its own holds the drawings of the iPhone screens. It is private to its owner until they share it.
- **Frames as files**: `npm run demo:build && npm run design:frames -- <folder>` saves every screen as one HTML file with its fonts and images inside. A design tool can import them.
- **Pictures of the real thing**: [screenshots](screenshots), 56 of them. `npm run design:screenshots` takes them again, about a minute on Linux with the database running.
- **Google Stitch**: [prompts to paste](stitch-prompts.md).

The frames are saved from the running page by `apps/demo/design/export-frames.ts`, so they show what is built and nothing else. The iPhone page is the exception: those are drawings, and they say so. After a change to a screen, build, export again and replace the frames. A change made on the canvas does not reach the code by itself.

## Where every design file lives

| What | Where | Made by | After a change |
|---|---|---|---|
| Colours, type, spacing, every component | `packages/ui/src/styles.css` | Hand | It is the source. Everything below follows it |
| The screens as code | `packages/ui/src/views.ts`, and `apps/web/src` for accounts and the admin panel | Hand | Run the tests |
| Pictures | `docs/design/screenshots/<screen>-<desktop or phone>-<en or ar>.webp`: website, overview, page, confirm, ledger, set-aside, dates, history, admin, admin-people, and four states: loading, empty, error, offline | `apps/web/design/screenshots.mjs`, from the running product with the sample people | `npm run design:screenshots` |
| Frames for a design tool | Not in the repository. Any folder you name | `apps/demo/design/export-frames.ts` | `npm run demo:build && npm run design:frames -- <folder>` |
| iPhone screens, drawn from their source | `docs/design/iphone/<screen>-<en or ar>.webp`, 14 screens in both languages. **Drawings, not pictures of a running app**, and each one says so. Words, colours and figures are the app's own. Type and icons are the web app's, because Apple licenses its own for Apple's tools | `mobile/ios/design/screens.ts` | `npm run design:iphone` |
| Canvas | The link above | Saved frames | Replace the frames |
| Icons and fonts | `lucide-static` and `@fontsource`, copied in at build time | Others, see [third party](../third-party.md) | Update the package |

Pictures show what fits in the window, at twice the size, 1360 by 900 or 390 by 844.

## The idea

Quiet paper. A screen says one thing in large type, and offers one thing to do about it. What is needed less often waits behind a line that opens.

| Decision | Why |
|---|---|
| One near-white ground, one slate blue, thin rules | Money is stressful enough. Nothing on the page competes with the figure |
| Glass in one place, the bar that moves you around | It floats over the page, so it may show what is under it. A second pane of glass would be decoration |
| One line of a statement at a time | A person checks better when there is one amount to compare with the page. The fields open only when something is missing, was refused, or has to be changed |
| "That is right" and "Correct it" | The two things a person can say about a copied line. A line is in the ledger only after both that and "Put in the ledger" |
| One bar of money, cut where each part ends | Set-aside is a share of what came in. Equal cards would hide the proportion |
| The next date as the title of the calendar | It is the answer to the question that brings a person there. The others are one line each |
| Income by currency closed on the overview | It is worth a look once a month, not every day |
| A waiting line is a ring on the chart, with no height | Its amount has not been confirmed, so it is not drawn as one |
| Western digits in Arabic | Amounts sit beside currency codes and file content. One digit style is easier to check |
| IBM Plex Sans with IBM Plex Sans Arabic, 400 and 500 | Drawn as one family, so mixed lines keep one weight |

The first look, a duplicate receipt book with carbon-copy blue, is in the history of this file and in the [prompts](stitch-prompts.md). The iPhone drawings in this folder still show it.

## Checked on 25 December 2026

| Rule | How | Result |
|---|---|---|
| One main button on a screen, one accent | By eye, on the pictures | Holds. Red appears only where something failed or cannot be undone |
| Figures line up | `tabular-nums` on every amount | Holds |
| Right to left without a second layout | Logical properties only, both languages in every picture | Holds. Amounts and codes stay left to right |
| No axe-core violation | `npm run test:e2e`, 34 screens and states, both languages, two sizes, light and dark | None |
| Keyboard alone, with a focus you can see | A test takes a line from the page to the ledger | Passes |
| Magnified four times, WCAG 1.4.10 | A test opens every screen 320 wide | Nothing scrolls sideways |
| Screen reader | **Not tried** | Open, in the backlog |

What the round of 23 December changed: the tabs on a phone had run into each other. An accountant's question looked like an error. The raw arithmetic came before the readable one. The same explanation stood under four dates. The disclaimer took a third of a phone screen, so the sentence after it now shows once, on the overview. Two messages said "nothing was saved" when a screen had only failed to load.

## What guided it

The look of 25 December came from drafts the owner approved, after a round with stronger glass that was too much. One skill set the direction (Frontend Design, by Anthropic). A second pass looked for generated-looking habits with the checklist of `unslop`. Both were read as guidance. A third round used the critique, accessibility and wording guides of the Design plugin. Mobbin did not connect and Subframe needs a sign-in, so neither was used. The Impeccable command-line tool downloads a program of its own, so it was not run.
