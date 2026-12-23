# 0022 Host the demo page alone

**Status** accepted, 23 December 2026. Nothing is deployed.

## Context

People should be able to try Keepside from a link, for free, without real data and without making the repository public.

## Decision

Only the demo page goes online. It is one file that runs the real engine in the browser on invented documents. Settings for Cloudflare Pages and Vercel are ready, and each takes one command after the owner has signed in. A workflow for GitHub Pages exists and runs only when someone presses the button.

The page is built here and uploaded finished, since it needs Tesseract, Poppler and ImageMagick to build.

A strict policy goes with it. It blocks every connection, so the page cannot send anything even if a mistake tried to.

## Turned down

- **Hosting the server.** It needs backups, someone who is told when it fails, and money after the free tier. It would also invite real data into a product that no accountant has checked.
- **Deploying from the checks.** It needs a token with rights at the host, kept in the repository.

## What it costs

GitHub Pages cannot send headers. The policy is missing there, so the other two are better.
