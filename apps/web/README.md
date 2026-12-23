# Web app

The product in a browser: sign up, add a page, check what was read, lock it, and see what to set aside. Every figure comes from the server.

`src/main.ts` holds what is on the screen and what each button does. `src/api.ts` is the only file that calls the server. `src/models.ts` turns answers into whole-number amounts. The screens come from [`packages/ui`](../../packages/ui/README.md), which the demo uses too.

The build has no framework and no source outside this repository. The server sends it with a policy that allows scripts from itself only.

**Start it:** `npm start`, then open http://127.0.0.1:8787

**Check it:** `npm run test:e2e`
