# Server

The HTTP server. It takes the person from the session and never from the request.

Every route is in [the API page](../../docs/api.md). No route turns a proposal into an entry: locking takes the fields a person sent.

Runs on one machine or in a container, and is not deployed. People open their own account, sign in with their email, and get back in with a code shown at sign-up, because nothing here sends a message. Wrong passwords lead to a wait that doubles.

`http.ts` holds refusals and request shapes, `context.ts` the session, `accounts.ts` everything about a person, `documents.ts` uploads and readings, `entries.ts` every way into the ledger, `people.ts` the accountant, `reports.ts` the figures and the history, `admin.ts` the team, `quota.ts` the daily limit on model calls, `keep.ts` deleting on time, `health.ts` and `log.ts` what an operator sees.

**Check it:** `npm run db:local && npm run test:db`. To try it: `npm run api`
