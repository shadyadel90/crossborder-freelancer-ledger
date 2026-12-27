# Domain

The rules of the ledger: money, rates, rule packs, set-aside, tax calendar, confirming, locking and correcting. It imports nothing from outside itself, and a test keeps it that way.

```ts
const amount = parseDecimal("2100.00", "USD");
const fx = { id: "fx-1", base: "USD", quote: "EGP", ...parseRate("50.2500"), source: "SAMPLE", isSample: true, asOf, capturedAt };
convert(amount, fx);                      // 105,525.00 EGP, rounded once
const { rules } = rulesFor("EG", 2026);   // from "@ledger/domain/rules", Node only
figureOf(rules, NO_CHOICE, receipts, expenses); // the parts, or why there is no figure
```

`confirmFields` and `lockEntry` take an actor and refuse anything but a person. `Ledger` only ever appends. Refusals are `LedgerRefusal` with a code that every caller can translate.

**Check it:** `npm test`

`rules/` holds the tax files, one for a country and a tax year, and the lists of countries and currencies. `@ledger/domain/rules` reads them from the disk, `@ledger/domain/rules/browser` is the part a page can use, and `@ledger/domain/countries` is the list of countries. `src/packs` has the first three packs, with invented rates. Only tests use them.
