# Design

## The one rule

A model may copy text from a page into a proposal. It may not decide anything. No amount enters a calculation until a signed-in person has confirmed it, and no model has a way to confirm, lock or compute.

```
file -> type check -> text -> gateway -> proposal
                                           |
                                  a person confirms each line
                                           |
                    rate snapshot -> locked entry -> set-aside
```

Four layers hold the rule, so one mistake is not enough to break it:

1. **Shape.** The schema has no field for a tax, a total set aside or an approval. A reply with an extra field is refused.
2. **Code.** `confirmFields` and `lockEntry` in `packages/domain` accept only a human actor.
3. **Server.** The API has no route that turns a proposal into an entry. It takes the person from the session, never from the request.
4. **Database.** The role that stores model output has no right to write confirmations, rates or entries. For the role that can, a trigger checks that the session belongs to a person and that the row names the same person.

## Money

- Amounts are integers of the smallest unit, in `bigint`, with the decimals ISO 4217 gives each currency. There are no floats. JSON carries decimal strings.
- Rounding is half away from zero, once, at the end of a conversion. PostgreSQL rounds the same way, so a trigger recomputes every home amount and refuses one that differs by a single unit.
- Set-aside buckets are summed exactly, rounded once, and split back with the largest remainder method. Parts always equal the total. A test checks 6,000 random years.
- An amount with more decimals than its currency has is refused, not rounded. It usually means the page was misread.
- A rate is stored with every entry: exact digits, source, the date it applies to, when it was stored, and whether it is a sample.

## Corrections

Locked entries, confirmations, rates, proposals and the audit log cannot be updated, deleted or truncated, even by the table owner, unless someone removes the triggers. A correction is a new entry that points at the old one. Each entry can be corrected once, so a chain has one newest version, and only that one counts.

## Tenants, regions and countries

Every row carries tenant, region and country, and every foreign key includes all three, so an entry cannot point at another tenant's confirmation. Row security compares them with settings that last for one transaction. A missing setting matches nothing. The two login roles own no tables and cannot bypass row security.

A country belongs to one region in the `countries` table, and a workspace cannot be created anywhere else. Adding a country means a row there, a rule pack, and a locale if the language is new.

What this does not do: row security trusts the settings, so an attacker who can run any SQL as `ledger_app` could change them. It protects against a forgotten filter or a guessed id, not against SQL injection. All queries are parameterised for that reason. Real residency also needs separate databases and buckets per region, which are not built.

## Reading documents

1. The type is decided from the first 512 bytes. The name has to agree with it. The file sits in quarantine until then.
2. The SHA-256 of the bytes is unique within a workspace, so the same file cannot be uploaded twice.
3. PDF text comes from pdf.js, photos go through Tesseract.
4. The gateway scans the text for sentences that give orders, checks the cache and the daily limit, and calls the first provider whose circuit is closed.
5. The reply must fit the JSON schema. If it does not, it goes back once with the errors. If it still does not fit, the next provider gets a turn, and after the last one there is no proposal.
6. Every amount must be printed on the line it cites, and that line must not be one that gives orders. Otherwise the amount is blanked for the person to fill in.

**Hidden instructions.** The pattern scan catches known shapes in English and Arabic and will miss others. It is a warning light. The protection is that nothing a model writes can reach the ledger by itself. Rule G1 in the evals uses a test double that obeys the document, to check exactly that.

**Cache.** The key covers tenant, region, country, prompt, schema, providers and the text with spacing and digit style evened out. It finds the same content in a different layout. It does not compare meaning with embeddings.

**Cost.** Whole micro-USD, rounded up per call. A live provider without a price does not start, because its calls could not be metered.

## People

Passwords use Argon2id behind a gate that runs four hashes at a time, queues 32 and turns the rest away. An unknown email takes the same path as a wrong password. Session tokens are random, stored as SHA-256, and bound to one workspace. Deleting an account clears the personal fields and keeps the ledger rows, whose references then point at nobody.

There is no sign-up endpoint, no password reset and no rate limit on sign-in attempts. A real product needs all three.

## Choices worth questioning

- **One database for all regions in the demo.** Simple to run and test. Wrong for production residency.
- **Set-aside for the whole year, not per payment.** Bands make each payment's share depend on what came before. The page shows what the next entry adds.
- **Expenses reduce profit in full.** Real rules limit some of them. No pack models that.
- **Rates come from the person or a sample table.** No rate provider is connected. The tax authorities checked accept more than one source, so the choice stays with the person.
