# Demo page

The website, the overview and the working screens in one HTML file. It runs the real engine and gateway in the browser with the offline mock.

`store.ts` holds a workspace for each country and calls the same confirm and lock code as the server. `main.ts` draws. `data.ts` says which documents each country shows. The invented history and rates are in `evals/story.ts`, shared with the sample people. `build.ts` extracts the documents' text and puts fonts, icons and code into the page.

Nothing is stored, so a reload starts over. The clock is fixed at 23 December 2026. `design/` saves the screens as frames.

`host/` holds the headers for a static host. The build copies them next to the page. How to put it online is in the [runbook](../../docs/runbook.md#put-the-demo-online). The same finished page is also written to `keepside/`, so a static host can serve it without rebuilding.

**Check it:** `npm test`, `npm run demo:build && npm run demo:walk`
