# Screens

The dashboard, the working screens and their styles, used by the demo page and by the web app.

`createViews(host)` returns functions from a plain model to markup. They hold no state and call nothing: a button carries the name of what it does, and the page acts on it. The demo fills the models from memory, the web app from the server.

`esc`, `data` and `ltr` in `kit.ts` are the only way for text from a page or a person to reach markup.

`styles.css` starts with the colours, each with a light and a dark value. `assets.ts` reads the fonts and icons while a page is built.

**Check it:** `npm test`, then the page walks and audits in [the test plan](../../docs/test-plan.md)
