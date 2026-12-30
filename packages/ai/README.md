# Reader gateway

Turns the text of a page into a proposal through any provider, and shows every step it took.

Order of steps: check the length, scan for orders, hide names, account numbers and contact details, cache, daily limit, provider, shape check, one repair, match with the page, cost.

`quota.ts` holds an estimated cost before each call and puts the real one in its place afterwards. `hide.ts` takes names, account numbers, emails, phone numbers, profile links and clear addresses out of the page and puts them back in the proposal. It finds a name by its label, title, column or place beside "from" and "to", or because the workspace knows it. A page with more than 500 different names is treated as too long and is not sent. **It misses a bare name anywhere else, and some phone numbers and most addresses without a label.** [Why it works this way](../../docs/adr/0024-the-model-does-not-see-who.md).

`index.ts` holds what a browser can run, the offline mock included. `live.ts` holds the two real adapters, so no key code reaches the page. **The adapters have only met fake replies.** The mock is a small rule-based program, not a model.

**Check it:** `npm test`, `npm run evals`
