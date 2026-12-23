# Design

- **Canvas**: [Crossborder ledger screens](https://claude.ai/artifact/RmQuhiTkLdjbHETFqTmmca). Website, dashboard, the flow from page to ledger, the other screens, and the foundations: colour, type, spacing, icons and component states. Arabic and English, phone and desktop. It is private to its owner until they share it.
- **Frames as files**: `npm run demo:build && npm run design:frames -- <folder>` saves every screen as one HTML file with its fonts and images inside. A design tool can import them.
- **Google Stitch**: [prompts to paste](stitch-prompts.md).

The frames are saved from the running page by `apps/demo/design/export-frames.ts`, so they show what is built and nothing else. After a change to a screen, build, export again and replace the frames. A change made on the canvas does not reach the code by itself.

## The idea

A duplicate receipt book. The sheet on top is the page you were given. The blue copy under it is what the reader wrote down. It turns to ink when a person confirms it, and only ink reaches the ledger.

| Decision | Why |
|---|---|
| Blue means copied and unchecked, ink means confirmed | One look says who vouches for a figure. A word or an icon always says it too |
| One strip of money, torn into parts | Set-aside is a share of what came in. Equal cards would hide the proportion |
| One row of months per currency, one scale, one ink | Currencies compare by height. A colour each would fight with the blue |
| A waiting line is a ring on the chart, with no height | Its amount has not been confirmed, so it is not drawn as one |
| Western digits in Arabic | Amounts sit beside currency codes and file content. One digit style is easier to check |
| IBM Plex Sans with IBM Plex Sans Arabic | Drawn as one family, so mixed lines keep one weight |

## What guided it

One skill set the direction (Frontend Design, by Anthropic). A second pass looked for generated-looking habits with the checklist of `unslop`. Both were read as guidance. Mobbin and Subframe need a sign-in and were not used. The Impeccable command-line tool downloads a program of its own, so it was not run.
