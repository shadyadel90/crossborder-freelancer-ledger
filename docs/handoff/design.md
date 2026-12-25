# Handoff for a designer

- **See it:** the [canvas](https://claude.ai/artifact/RmQuhiTkLdjbHETFqTmmca), or the page itself with `npm run demo:build && npm run demo`. The canvas is a copy. The page is the truth.
- **Idea and reasons:** [design notes](../design/README.md).
- **Tokens:** the first block of `packages/ui/src/styles.css`. Each colour has a light and a dark value. Use the name, not the value.

## Before you change something

| Rule | Because |
|---|---|
| One thing in large type and one main button on a screen | It is the whole design. What does not serve that thing goes behind a line that opens |
| Glass only on the bar that moves you around | A second pane would be decoration |
| A state never by colour alone | Every state has a word or an icon as well |
| The disclaimer stays on every screen, word for word | It is a condition of the project |
| Labels such as "sample", "illustrative" and "offline mock" stay beside the figure | Without them the figure is a false claim |
| Text at least 4.5 to 1, controls at least 44 high, text at least 13 | `npm run test:e2e` and `npm run demo:audit` measure it on every screen |
| Check Arabic with every change | Words are often longer, lines are taller, arrows turn, amounts do not |

## Screens

Website, Overview, Documents (one line at a time: read, right, in the ledger), Ledger, Set aside, Calendar, Checks. In the web app also the way in, Account, History, and the admin panel with Numbers, People, Team, Changes and You. Each in both languages, light and dark. Pictures of all of them are in [screenshots](../design/screenshots).

## Open questions

- The list of documents is behind a button. Is that right for someone with twenty files?
- Lines are checked one at a time. Is that right for a statement with sixty lines?
- Nobody outside the project has used it. Every choice here is a guess until a freelancer has tried it.
