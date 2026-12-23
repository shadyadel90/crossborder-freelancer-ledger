# Handoff for a developer

## The first hour

1. `npm ci && npm test`. Everything should pass with nothing else installed.
2. `npm run seed:demo && npm start`. Sign in at http://127.0.0.1:8787 as one of the people it names, and take a line that waits to the ledger.
3. `npm run demo:build && npm run demo`. Open "How it was read" and press the four buttons under "Try to break it".
4. Read `packages/domain/src/ledger.ts`, about 130 lines. The rest of the system protects what it says.
5. Read [the design](../design.md), then the [decision records](../adr/README.md) that surprise you.

## Three rules not to break

- **No path from a model to the ledger.** If a change needs a model to confirm, lock, store a rate or add numbers, the change is wrong.
- **No float for money.** `Number(...)` on an amount is allowed only to draw a bar or its short label.
- **Say what is not real.** A stub, a sample rate or a mock result carries its label wherever it is shown.

## Where to change what

| To | Change | And also |
|---|---|---|
| Add a country | A pack in `packages/domain/src/packs`, `PACKS`, `CountryCode`, `REGION_OF`, a row in the `countries` table, the token pattern in `apps/api/src/context.ts` and `log.ts`, `COUNTRIES` in `apps/api/src/http.ts`, `apps/web/src/main.ts` and `apps/demo/src/main.ts`, `Country` in the iPhone app | Hand-worked tests, notes in Arabic on the web and in the iPhone app, a history in `evals/story.ts`, documents in `apps/demo/src/data.ts` |
| Add a currency | `EXPONENT` in `money.ts` and a row in the `currencies` table, in a new migration | Sample rates for each home currency, or a test fails |
| Add a language | A message file, `Lang` and a line in `localeFor` | The type checker lists every missing message. Extend the wording tests to the new language |
| Add a provider | A class with one `complete` method in `packages/ai/src/live.ts` | A fake-HTTP test for its failures and its token counts |
| Change a screen | `packages/ui/src/views.ts` and `styles.css`. What a button does is in `apps/web/src/main.ts` and `apps/demo/src/main.ts` | Both languages, phone and desktop, then `npm run test:e2e`, the page walk, the audit and new [frames](../design/README.md) |
| Change a table | A new migration. Never edit an old one | An isolation test for any table with a tenant |

## Things that look odd and are on purpose

- Triggers have names in alphabetical order, because PostgreSQL runs them in that order. The person check must come before the amount check.
- The page sends the id of the person it was opened for, and the server compares it. See [decision 23](../adr/0023-what-ends-when-someone-leaves.md).
- An amount is locked as it was shown, not as it stands in the field. Someone can type while the check is on its way.
- Digits are Western in Arabic. See [the design notes](../design/README.md).
- The waiting ring on the income chart has no height. Its amount is not confirmed.
- The screens put together strings of HTML. Everything that did not come from the source goes through `esc`, `data` or `ltr` first.

## State on 23 December 2026

Works and is tested: the rows marked built and tested in the README. Written and never compiled: the screens of the iPhone app. Their logic is tested, see [its handoff](iphone.md). Never called: a real model. The next work is in the [backlog](../sprints/backlog.md). The first three merges have their [records in files](../pull-requests/README.md). Later ones are pull requests on GitHub.
