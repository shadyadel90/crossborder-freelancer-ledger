# 0011 A cookie for the browser, a token for the phone, a code to get back in

**Status** accepted, 23 December 2026.

## Context

The web app and the phone use the same server. A token that page scripts can read can be stolen by a bad script. A cookie is sent by the browser even when another site made the request. And this project sends no messages, so "we emailed you a link" is not available.

## Decision

- **Browser:** the token sits in a cookie with `HttpOnly` and `SameSite=Strict`, for 12 hours. A request that changes something also needs a header that only our own page adds.
- **Phone:** the token goes in the `Authorization` header and is kept in the Keychain, for 30 days. Renewing it makes a new one and ends the old one.
- **Forgotten password:** sign-up shows a recovery code once, 20 letters and digits. It works one time, ends every session and gives the next code. Changing the password gives a new code too.
- **Guessing:** five wrong tries for one email from one address, then a wait that doubles from a minute to an hour. Wider limits cover one address trying many emails and one email tried from many addresses. The count is in the database.

## Turned down

- **A signed token that needs no lookup.** It cannot be ended before it expires.
- **Locking an account after too many tries.** Anyone could then lock someone else out.
- **An email link for the password.** Better for most people. It needs a mail service and real messages.

## What it costs

A person who loses both the password and the code has lost the account. Sign-up says when an email is taken, because it has no message to send instead, so it is limited to ten tries per address before a wait. Fifty wrong tries from many addresses do make the owner wait too.
