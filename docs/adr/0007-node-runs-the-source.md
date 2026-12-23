# 0007 Node runs the TypeScript source, in npm workspaces

**Status** accepted, 23 December 2026.

## Context

The project has eight small packages that share types. It should start on a new machine with few steps.

## Decision

Node 22.18 runs `.ts` files as they are, and `tsc` only checks types. npm workspaces link the packages. Tests use the runner that comes with Node. Only the demo page is bundled.

## Turned down

- **A build step for each package.** Slower feedback, and compiled files that can be out of date.
- **A monorepo tool.** It pays off with many packages and slow builds. Everything here finishes in seconds.

## What it costs

Only syntax that can be erased is allowed, so no enums and no parameter properties. Node versions before 22.18 need a flag.
