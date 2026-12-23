# Sprint 2

**23 December 2026, 18:32 to midnight UTC.** The work of one AI agent, directed by the project's owner, with a break from about 20:30 to 22:20. The times are those of the pull requests on GitHub.

**Goal.** A complete product in place of a demo: accounts, a server that keeps things, a web app, an iPhone app, an admin panel, and a way to check, release and run all of it.

| Merged | Story | Pull request | State |
|---|---|---|---|
| 18:42 | Checks on every pull request | [1](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/1), [2](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/2) | Done |
| 19:35 | Accounts, sign-in with a limit on tries, a recovery code | [14](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/14) | Done |
| 19:35 | A page from upload to locked entry through the server | [23](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/23) | Done |
| 20:04 | The web app, tested end to end | [26](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/26) | Done |
| 20:08 | The name Keepside | [27](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/27) | Done. Nobody has checked the name with a trade mark register |
| 20:13 | An accountant who checks, and a reason for a changed rate | [28](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/28) | Done |
| 20:18 | A history that shows when it was changed | [29](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/29) | Done |
| 22:25 | Admin panel | [30](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/30) | Done. No second factor |
| 22:28 | Slow queries measured and fixed | [31](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/31) | Done |
| 22:32 | Pages deleted when their time is up | [32](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/32) | Done |
| 22:36 | Health checks, a clean log, containers | [33](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/33) | Done |
| 22:39 | A release for every merge, and a search for keys | [34](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/34) | Done |
| 22:43 | Sample people in one command | [35](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/35) | Done |
| 22:50 | The iPhone app | [36](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/36) | Logic tested. **Screens never compiled.** Carried over |
| 22:53 | Say what was saved when an answer is lost | [37](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/37) | Done |
| 23:02 | Holidays, and notes with sources for each country | [38](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/38) | Done. **No accountant has seen them** |
| 23:12 | The demo page ready for a free host | [39](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/39) | Ready. **Not deployed** |
| 23:16 | README, pictures, wording and design pass | [40](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/40) | Done. No screen reader |
| 23:25 | The review settled | [41](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/41) | Done |
| 23:34 | The iPhone screens, drawn | [42](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/42) | Done. Drawings, not pictures of a running app |

Not started: a call to a real model. It needs a key and spends money, so the owner decides.

## Review

What a person can do now: open an account, add a page, check every field against the page beside it, lock it with its rate, correct it later, see what to set aside and which dates come next, let an accountant look and ask, take the ledger out as CSV, prove that the history was not changed, and close the account. Someone on the team can put an account on hold and cannot see a single amount.

**The AI review.** A separate AI agent read everything built in this sprint and tried it on running servers. It proved fourteen problems and read a fifteenth. Two were serious. A session could outlive a password change, and an amount typed at the wrong moment could be locked although another was on the screen. All fifteen are fixed, each with a test where a test is possible. It is not a review by a person, and there has been none.

## Looking back

- **Kept:** trying each new test on the old code. One new test passed there, so it proved nothing and was written again.
- **Kept:** looking at pictures of every screen. That is how the tabs that ran into each other, and an accountant's question dressed as an error, were found.
- **Kept:** small merges behind green checks. The checks stopped two real faults: an upload answered before it was stored, and a pack's version copied into a test.
- **To change:** the review came at the end. Two of its findings had been in the pull request for accounts, merged four hours earlier. Review each larger one before it is merged.
- **To change:** the limit on sign-ups per address also held up our own browser tests, twice. A test file opens a stage of its own when it signs up more than ten people.
- **To change:** the iPhone screens were written long before anyone could look at them. Build on a Mac before the next one is added.
