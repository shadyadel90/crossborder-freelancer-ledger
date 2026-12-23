# Server

The HTTP server. It takes the person from the session and never from the request.

Sign in, upload, extract, confirm, give a rate, lock, correct, then read entries, set-aside, dates, usage and the audit log. No route turns a proposal into an entry.

Runs locally only. People open their own account, sign in with their email, and get back in with a code shown at sign-up, because nothing here sends a message. Wrong passwords lead to a wait that doubles.

`http.ts` holds refusals and request shapes, `context.ts` the session, `accounts.ts` everything about a person, `server.ts` the pages and the ledger.

**Check it:** `npm run db:local && npm run test:db`. To try it: `npm run api`
