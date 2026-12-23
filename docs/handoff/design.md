# Handoff for a designer

- **See it:** the [canvas](https://claude.ai/artifact/RmQuhiTkLdjbHETFqTmmca), or the page itself with `npm run demo:build && npm run demo`. The canvas is a copy. The page is the truth.
- **Idea and reasons:** [design notes](../design/README.md).
- **Tokens:** the first block of `apps/demo/src/styles.css`. Each colour has a light and a dark value. Use the name, not the value.

## Before you change something

| Rule | Because |
|---|---|
| Blue only for unchecked copies, links and the one main button | It is the signal for "nobody has checked this" |
| A state never by colour alone | Every state has a word or an icon as well |
| The disclaimer stays on every screen, word for word | It is a condition of the project |
| Labels such as "sample", "illustrative" and "offline mock" stay beside the figure | Without them the figure is a false claim |
| Text at least 4.5 to 1, controls at least 44 high, text at least 13 | Measured on every screen. Keep it so |
| Check Arabic with every change | Words are often longer, lines are taller, arrows turn, amounts do not |

## Screens

Website, Overview, Documents (copied, confirmed, locked), Ledger, Set aside, Calendar, Checks. Each for Egypt, the UK and the US, in both languages, light and dark.

## Open questions

- The list of documents is hidden behind a button on tablets. Is that right for someone with twenty files?
- On a phone the page and the fields are one above the other. Comparing them means scrolling.
- Nobody outside the project has used it. Every choice here is a guess until a freelancer has tried it.
