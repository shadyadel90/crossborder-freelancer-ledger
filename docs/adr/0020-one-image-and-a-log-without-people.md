# 0020 One image, and a log without people in it

**Status** accepted, 23 December 2026.

## Context

The server ran from a checkout on a developer's machine. It printed plain sentences, so a failed request could not be followed, and nothing said whether it could do its work.

## Decision

**One image** holds the server, the web app and the demo page. It runs as an ordinary user on a read-only file system and writes to one folder. `docker-compose.yml` adds PostgreSQL 16 and binds to 127.0.0.1 only.

**A password for each database role**, worked out from one secret with HMAC-SHA-256. The server sets them after it has brought the tables up to date. A leaked password of one role opens none of the others.

**Two probes.** `/healthz` says the process answers. `/readyz` asks both database roles and the storage folder, waits two seconds at most, and names the part that fails.

**A log of our own**, 40 lines of code. One JSON object to a line, with a trace id that the caller also gets. It writes the pattern of a route and never the address. Every text in it goes through one function that takes out what looks private.

## Turned down

- **The logger that comes with Fastify.** It writes addresses and headers unless each is switched off, which is the wrong way round here.
- **OpenTelemetry.** Nothing collects traces yet. The trace id already has its format.

## What it costs

A name cannot be recognised by a pattern, so the rule that no code passes one is kept by a test over a whole visit and by review.

The owner of the tables must be allowed to pass row security, because the functions that the narrow roles call run as the owner. Some hosted databases do not give that right by default.

The image was built and started on GitHub's machines. It has not run anywhere else.
