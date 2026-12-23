# 0023 What ends when someone leaves

**Status** accepted, 23 December 2026. It followed an AI review of Sprint 2, which proved each problem below on a running server.

## Context

An owner could close the account and leave an accountant, or anyone holding an open invitation, reading the ledger with nobody left to stop them. Someone who signed out without a connection saw the sign-in page while the session went on. Two windows of one browser share a cookie, so after a change of person in one, the other could lock its line in the new person's ledger.

## Decision

- **Closing** ends the access of everyone the owner let in and every open invitation, in the same transaction. The entries stay, without names, until their pages and records reach their own dates.
- **Signing out** counts only when the server has confirmed it. Until then the page says that the person is still signed in.
- **A window speaks for one person.** The web page sends the id it was opened for. The server refuses the request when someone else is signed in, and the page then shows the new person's account.
- **A new password** ends every session that began before it, also one that is being renewed at that moment.
- No answer about a person may be kept by a browser. Pictures of pages live in the open window only.

## Turned down

- **Leaving the accountant in after the owner closes.** Some would want it for the records. Nobody could end it afterwards, and the owner can download the CSV before closing.
- **A sign-in for each window.** Safer still, and it would sign people out whenever they open a link in a new tab.

## What it costs

Going back to a page draws its picture again on the server.
