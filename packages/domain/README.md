# Domain

The rules of the ledger: money, rates, rule packs, set-aside, tax calendar, confirming, locking and correcting. It imports nothing from outside itself, and a test keeps it that way.

```ts
const amount = parseDecimal("2100.00", "USD");
const fx = { id: "fx-1", base: "USD", quote: "EGP", ...parseRate("50.2500"), source: "SAMPLE", isSample: true, asOf, capturedAt };
convert(amount, fx);                      // 105,525.00 EGP, rounded once
calculateSetAside(PACKS.EG, receipts, expenses);
```

`confirmFields` and `lockEntry` take an actor and refuse anything but a person. `Ledger` only ever appends. Refusals are `LedgerRefusal` with a code that every caller can translate.

**Check it:** `npm test`
