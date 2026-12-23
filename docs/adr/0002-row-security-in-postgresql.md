# 0002 PostgreSQL row security separates tenants

**Status** accepted, 23 December 2026.

## Context

A ledger holds other people's income. A forgotten `WHERE` clause or a guessed id must not show one person's rows to another. Region and country matter too, because a workspace belongs to one of each.

## Decision

Every row of a workspace carries tenant, region and country. Forced row security compares them with settings that last for one transaction. The app signs in with two roles that own nothing and cannot bypass the policies. Foreign keys include all three columns.

## Turned down

- **Filters in the application only.** One forgotten filter is a leak, and tests rarely cover the query nobody thought of.
- **A schema or a database for each tenant.** Strong separation, but migrations and connections grow with every customer. Worth another look for region separation.
- **Session settings that last for a connection.** With a pool, the next user could inherit them.

## What it costs

The policies trust the settings, so code that can run any SQL could change them. They stop a mistake, not SQL injection. Queries are parameterised for that reason.
