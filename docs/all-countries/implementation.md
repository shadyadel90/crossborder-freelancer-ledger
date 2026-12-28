# Implementation

What was built, in order. Filled in with each pull request.

| Pull request | What changed | Still open from it |
|---|---|---|
| [Plan](https://github.com/shadyadel90/crossborder-freelancer-ledger/pulls?q=head%3Adocs%2Fall-countries-plan) | This folder and 13 decision records | Nothing |
| [Rule files](https://github.com/shadyadel90/crossborder-freelancer-ledger/pulls?q=head%3Afeat%2Frule-files) | The reader, the engine, and Egypt 2026 as `estimate`. `npm run rules:count` prints the count for each level | Whether the personal exemption covers freelancers in Egypt |
| [United Kingdom and United States](https://github.com/shadyadel90/crossborder-freelancer-ledger/pulls?q=head%3Afeat%2Fuk-us-rules) | United Kingdom 2026 to 2027 as `official`, United States 2026 as `estimate`, and an optional `holidays` list in a rule file | Scotland's bands, state tax in the United States, and other filing statuses there |
| [Every country](https://github.com/shadyadel90/crossborder-freelancer-ledger/pulls?q=head%3Afeat%2Fevery-country) | The server, the web app and the demo use the rule files. 243 countries and territories, 155 currencies, migration 014, `GET /v1/countries`, `GET /v1/rules`, `POST /v1/tax-choice`, a level on every figure, a percentage of your own. The old packs are out of the apps | Suggestions are in the files and not on a screen. Older phone apps know three countries and need a number in `change`, so the server sends a zero there and says `figure: false` |
| [United Arab Emirates, Saudi Arabia, Germany](https://github.com/shadyadel90/crossborder-freelancer-ledger/pulls?q=head%3Afeat%2Fae-sa-de-rules) | United Arab Emirates 2026 as `official`, Saudi Arabia and Germany 2026 as `estimate`. A bucket can start from an earlier bucket (`of`), be capped at a share (`atMostShare`), and a minimum on receipts holds in a losing year | Social insurance in all three, VAT registration limits in the Emirates and Saudi Arabia, and weekend rules for dates |
| [The phones](https://github.com/shadyadel90/crossborder-freelancer-ledger/pulls?q=head%3Afeat%2Fphones-every-country) | Android and iPhone take countries and currencies as codes, and list them from `GET /v1/countries` with the phone's own names and a search. Without a figure they show the income and why, never a zero. The level, the borrowed year, what is not counted, the sources, the choice of system and a percentage of your own are on the set-aside screen. Names and dates are read in both languages | The country list and the choice are not in the walks on the emulator and the simulator yet. Suggestions are on no screen |

## Where the two lists come from

`packages/domain/rules/currencies.json` holds the national currencies in use, 155 of them. The published list one of ISO 4217 could not be opened from the machine this was made on, so the codes come from the list Node 22 has (`Intl.supportedValuesOf`, ICU 78.3), without the withdrawn ANG, BGN, CUC, HRK, SLL and ZWL and the units XDR and XSU, and with VED. The decimals are those of ISO 4217. For 16 currencies, such as PKR and IQD, the system rounds to fewer decimals than ISO does, which is why the file and not the system decides. **Somebody should still compare the file with list one on the site of SIX, which keeps it.**

`packages/domain/rules/countries.json` has every ISO 3166-1 code with people living there, and XK. AQ, BV, GS, HM, IO, TF and UM are left out. The clock is that of the capital in the system's `zone.tab`. Names are not in the file.

A country without a file is counted by calendar year. The screen says that this is our grouping and not the law.
