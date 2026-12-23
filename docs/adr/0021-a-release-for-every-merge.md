# 0021 A release for every merge, and no deployment

**Status** accepted, 23 December 2026.

## Context

Checks ran on each pull request and their build was thrown away. Nobody could say which build belonged to which merge. The owner has not chosen a host, and nothing here may cost money.

## Decision

After a merge the checks run again on `main`. When all three jobs pass, a fourth files a release in this private repository: the demo page, the built web app, the source and their SHA-256 sums. The first two are the files the browser tests ran on, not a second build.

The number is `0.2.` and the number of the run, so it only goes up.

Only that job may write to the repository. The others can read it and hold no key.

Every run also searches all commits for keys with Gitleaks, and stops on a package with a known serious hole.

## Turned down

- **Deploying on merge.** Needs an account with a host, and a decision that is not ours.
- **Pushing the image to a registry.** Storage for private images is limited before it costs money. `docker compose up --build` makes the same image from the released source.
- **Releasing by hand.** The step that is skipped is the one done by hand.

## What it costs

A release for each merge makes a long list. Each run on `main` takes about ten minutes from the free allowance.
