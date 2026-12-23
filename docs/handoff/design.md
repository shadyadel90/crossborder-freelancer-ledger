# Handoff for a designer

- **See it:** the [canvas](https://claude.ai/artifact/RmQuhiTkLdjbHETFqTmmca), or the page itself with `npm run demo:build && npm run demo`. The canvas is a copy. The page is the truth.
- **Idea and reasons:** [design notes](../design/README.md).
- **Tokens:** the first block of `packages/ui/src/styles.css`. Each colour has a light and a dark value. Use the name, not the value.

## Before you change something

| Rule | Because |
|---|---|
| A blue value in a field, a slip or a list means nobody has checked it | It is the signal of the whole design. Blue also marks links, the main button, the first tax part and a few labels, so add no more |
| A state never by colour alone | Every state has a word or an icon as well |
| The disclaimer stays on every screen, word for word | It is a condition of the project |
| Labels such as "sample", "illustrative" and "offline mock" stay beside the figure | Without them the figure is a false claim |
| Text at least 4.5 to 1, controls at least 44 high, text at least 13 | `npm run test:e2e` and `npm run demo:audit` measure it on every screen |
| Check Arabic with every change | Words are often longer, lines are taller, arrows turn, amounts do not |

## Screens

Website, Overview, Documents (copied, confirmed, locked), Ledger, Set aside, Calendar, Checks. In the web app also the way in, Account, History, and the admin panel with Numbers, People, Team, Changes and You. Each in both languages, light and dark. Pictures of all of them are in [screenshots](../design/screenshots).

## Open questions

- The list of documents is hidden behind a button on tablets. Is that right for someone with twenty files?
- On a phone the page and the fields are one above the other. Comparing them means scrolling.
- Nobody outside the project has used it. Every choice here is a guess until a freelancer has tried it.
