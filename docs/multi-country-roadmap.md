# Multi-country roadmap

> Estimates only. NOT licensed tax, legal, or accounting advice. Verify every rule pack with a licensed accountant in your jurisdiction.

**This page is history.** The plan that is being built is in [all-countries](all-countries/scope.md). Since 27 December 2026 a person in any of 243 countries and territories can sign up, and the rules are files in `packages/domain/rules`, each with a level and its sources. `npm run rules:count` prints how many countries are at each level.

What follows was written when there were three packs with invented rates. Those are kept in `packages/domain/src/packs` for the tests of the first engine, and no app uses them.

`CONFIGURABLE_DEMO_POLICY` below means: a later pack may be drafted with invented round numbers, marked unverified, and kept behind the same disclaimer. It does not mean a tax authority, a statute, or a licensed adviser has approved anything.

## Why packs were not added in this change

Adding a country touches `CountryCode`, `PACKS`, the `countries` table, token patterns, API `COUNTRIES`, web and demo country lists, iPhone `Country`, Arabic labels, evals and seed data. [PR 45](https://github.com/shadyadel90/crossborder-freelancer-ledger/pull/45) owns `apps/demo/src/main.ts`. This change leaves that file alone. Existing tests stay on the three current countries.

## Current residency

| Country | Region | Home currency | Pack |
|---|---|---|---|
| EG | me-central | EGP | `eg-freelancer-demo` |
| GB | eu-central | GBP | `gb-self-assessment-demo` |
| US | us-east | USD | `us-schedule-c-demo` |

One database holds every region. Separate regional databases are not built. See [SAD infra](../doc/SAD.md).

## Proposed demo packs, unverified

None of these rows is an official rate table. Dates, bands and social charges stay empty until a person reads the authority page and an accountant signs the pack.

| Continent | Country | Code | Proposed region | Home currency | Policy mark | Status |
|---|---|---|---|---|---|---|
| Africa | Egypt | EG | me-central | EGP | `CONFIGURABLE_DEMO_POLICY` | Built, illustrative, weakest pack |
| Europe | United Kingdom | GB | eu-central | GBP | `CONFIGURABLE_DEMO_POLICY` | Built, illustrative |
| Europe | Germany | DE | eu-central | EUR | `CONFIGURABLE_DEMO_POLICY` | Roadmap only. Unverified |
| Middle East | United Arab Emirates | AE | me-central | AED | `CONFIGURABLE_DEMO_POLICY` | Roadmap only. Unverified. AED already exists as a foreign currency |
| Asia-Pacific | Singapore | SG | proposed `ap-southeast` | SGD | `CONFIGURABLE_DEMO_POLICY` | Roadmap only. Unverified. Needs a `regions` row and SGD in `currencies` |
| North America | United States | US | us-east | USD | `CONFIGURABLE_DEMO_POLICY` | Built, illustrative. No state pack |
| Latin America | Brazil | BR | proposed `sa-east` | BRL | `CONFIGURABLE_DEMO_POLICY` | Roadmap only. Unverified. Needs a `regions` row and BRL in `currencies` |

EUR is already a foreign currency. A Germany workspace would still need EUR as a home currency on the `countries` row.

## What a new pack must carry

Follow [ADR 0005](adr/0005-rule-packs-are-data.md) and `validatePack`:

1. `status: "ILLUSTRATIVE_DEMO_ONLY"` until an accountant signs.
2. The disclaimer, word for word.
3. Every bucket `rateStatus: "ILLUSTRATIVE_NOT_OFFICIAL"`.
4. Citations with `https` URLs and `checkedOn`. Invented bands stay labelled invented.
5. `notConfirmed` lists every open question.
6. Hand-worked set-aside tests, calendar tests, Arabic notes, demo documents, eval story, iPhone fixtures.
7. A `countries` row whose region matches residency.

Do not copy a real person's tax number, a real statement, or a rate presented as official.

## Sign-off before a pack loses the illustration mark

| Step | Done when |
|---|---|
| Authority pages read | Dates and filing duties cite the authority, not a blog alone |
| Accountant in that country | Named person, date, pack version. Disclaimer stays |
| Effective-date version | Old locked years keep the pack version they used (`rules.used` in the history) |
| Residency | Database and bucket in the country's region |
| Product lists | API, web, demo, iPhone and seed all agree |

Until those steps, the pack stays a demo illustration.

## Open questions by proposed country

These are research prompts, not findings.

| Country | Ask a licensed local accountant |
|---|---|
| Germany | Income tax on self-employed profit, trade tax exposure, VAT registration, tax-year dates, which FX rate is accepted |
| UAE | Whether a freelancer is in corporate tax or a free-zone regime, VAT, which FX rate is accepted. Do not assume a zero personal income tax without a signed reading |
| Singapore | Individual income tax on self-employed profit, GST registration, tax-year dates, FX source |
| Brazil | Carnê-leão or equivalent monthly duty, IRPF bands, municipal ISS, FX source |

Egypt, UK and US open questions stay in [tax sources](tax-sources.md).

## Live FX and regions

A live feed is designed in [SAD](../doc/SAD.md). Sample rates stay for tests. A new home currency needs sample or confirmed quotes against every foreign currency the ledger already accepts.

## Order of work

1. Keep `EG` / `GB` / `US` green.
2. Add residency rows and currencies in a migration, still without opening sign-up.
3. Add one `CONFIGURABLE_DEMO_POLICY` pack with invented bands and the disclaimer.
4. Accountant sign-off for that one country.
5. Only then consider a second continent.

KSA and other GCC states, other EU members, and other LatAm or APAC countries wait until the four roadmap countries above have the same checklist.
