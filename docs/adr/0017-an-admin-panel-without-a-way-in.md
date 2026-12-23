# 0017 The admin panel has no way into a ledger

**Status** accepted, 23 December 2026. The owner asked for an admin panel.

## Context

Someone has to see who has an account, stop one that is misused, and decide who else may do that. A usual admin panel does this with a role that can read everything, and then every freelancer's income is one careless click or one stolen password away.

## Decision

The people who run the service are kept apart from the people who use it. They have their own table, sign-in, cookie, page and script. A freelancer's session opens nothing there, and no freelancer can be given a staff role.

The panel uses its own database role, `ledger_admin`. That role has no right to any table with entries, rates, pages, readings, checks or history. A mistake in the server's code cannot show an amount, because the database refuses the question.

It can read who has an account, and how many pages were read each day. It can change nothing directly. Every change goes through a database function that looks up who is asking, checks that they are an admin, makes the change and writes the log in one transaction.

| Role | Can |
|---|---|
| Support | See people, numbers, the team and the log |
| Admin | Also put a person on hold and let them back in, add staff, change their role and end their access |

A person on hold is signed out at once. Their ledger is not touched, and their own history says that support did it. Nobody can change their own staff access, and changes wait for each other, so one admin always remains.

The first admin is added on the server with `npm run admin:add`. A first password is shown once and opens only the page that replaces it.

## Turned down

- **An "admin" role inside a workspace.** It would sit behind the same row security that must keep it out.
- **Signing in as a freelancer to help them.** It is the way in that this decision is about.
- **Letting an admin change owner and accountant roles.** Only the owner decides who sees their ledger. Making someone an owner from outside would open it.

## Left out

A second factor at sign-in, which this needs before real use. A log of what staff looked at, as they can see names and emails. Deleting an account for someone who cannot sign in. A limit on calls for each workspace.
