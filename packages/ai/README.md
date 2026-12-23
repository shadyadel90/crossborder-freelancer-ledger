# Reader gateway

Turns the text of a page into a proposal through any provider, and shows every step it took.

Order of steps: scan for orders, cache, daily limit, provider, shape check, one repair, match with the page, cost.

`index.ts` holds what a browser can run, the offline mock included. `live.ts` holds the two real adapters, so no key code reaches the page. **The adapters have only met fake replies.** The mock is a small rule-based program, not a model.

**Check it:** `npm test`, `npm run evals`
