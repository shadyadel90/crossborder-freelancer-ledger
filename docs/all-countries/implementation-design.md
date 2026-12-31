# Implementation design

## A rule file

`packages/domain/rules/EG-2026.json`. Percentages are text, so no digit is lost. Amounts are whole units of the home currency.

```json
{
  "country": "EG", "taxYear": 2026, "version": "2026.1", "level": "official",
  "currency": "EGP", "timeZone": "Africa/Cairo", "taxYearStart": { "month": 1, "day": 1 },
  "schemes": [{
    "id": "normal", "name": { "en": "Normal system", "ar": "النظام العادي" }, "when": null,
    "buckets": [{
      "id": "income-tax", "kind": "income", "name": { "en": "Income tax", "ar": "ضريبة الدخل" },
      "base": "profit", "share": "100", "deduct": 0, "minus": [],
      "tables": [{ "upTo": null, "bands": [[0, "0"], [40000, "10"]] }],
      "cite": [0]
    }]
  }],
  "notCounted": [{ "en": "...", "ar": "..." }],
  "deadlines": [{ "id": "annual-return", "kind": "file", "month": 3, "day": 31, "yearOffset": 1, "weekend": "keep", "name": {}, "when": {}, "cite": 1 }],
  "suggestions": [{ "id": "simplified", "if": { "receiptsUnder": 20000000 }, "text": {}, "cite": 2 }],
  "sources": [{ "title": "...", "publisher": "...", "official": true, "taxYear": 2026, "url": "https://...", "checkedOn": "2026-12-27", "supports": "..." }],
  "open": [{ "en": "...", "ar": "..." }],
  "examples": [{ "scheme": "normal", "receipts": 600000, "expenses": 0, "expect": { "income-tax": "..." } }]
}
```

A few fields came with the first file. A table may say `under` in place of `upTo`, for a law that says "less than". A scheme says `steps: true` when its law has a step where more profit leaves less, and `receiptsUpTo` when it is closed above some receipts. An entry in `notCounted` says `most: true` when most freelancers pay it, and then the level is `estimate`. A suggestion may add a question in `ask`. `holidays` lists days that a `next-weekday` date also moves past, as a month with a `day` or with a `weekday` and its `nth`, each with a source. A field left out means none, and a field the reader does not know is refused.

## How a bucket is worked out

1. Start from the year's profit, from receipts, or from what an earlier bucket came to (`base: "bucket"` with its name in `of`).
2. If `receiptsOver` is set and receipts are not above it, the bucket is zero.
3. Take `share` percent, then `deduct`, then each `minus` (a percent of an earlier bucket). Not below zero.
4. Pick the first table whose `upTo` holds the taxable amount, and apply its bands, up to `atMostShare` percent of the taxable amount when it is set. Or apply the `curve`.
5. Take off `credit`, not below zero. Raise to `minimum` when step 1 gave more than zero. Cap at `maximum`.

Amounts are held in a fixed scale of 10^16 parts of a minor unit, which is exact for two shares and two rates in a row. The validator refuses a longer chain. The total is rounded once, half away from zero, and split over the buckets by largest remainder.

A `curve` zone is `(square * y + line) * y + plus`, where `y` is a ten-thousandth of the amount above the zone's start. The amount and the result are cut down to whole units, as the German law says.

## Which file is used

`rulesFor(country, taxYear)` gives `{ rules, borrowed }`. It takes the file of that year, else the nearest earlier one with `borrowed: true`, else the earliest one. The history notes the version for each tax year. When the noted version differs, the answer adds `was: { version, setAside }`.

## What a person chooses

`tax_choices`: workspace, tax year, scheme or own percentage, who, when. Append only, row security, newest counts, each one in the history. Only the owner writes.

## Same payment

`likelySame` returns up to three entries that count, have the same direction and are not from the same page: same currency and amount within 45 days when the kind of page differs, within 3 days when it is the same kind, or home amounts within 3 percent within 45 days when both differ. A lock without an answer gets 409 `SAME_PAYMENT` with those entries, and the database refuses it too. The preview does not show them, so the phone apps get what they got before.

### On Android

`Line` in `core` carries all three. A correction is a line that starts from an entry (`fixes`), so it has the same fields, questions, preview and last button as any other line. It sends only what is different. The rate goes along when it, the day or the currency is another one, and a new day or currency empties the rate, so the server asks for one.

A 409 `SAME_PAYMENT` puts its entries on the line (`alike`). Both payments are shown, and the one press that goes on is an answer: `sameAs`, or `notSameAs` with every entry the person was shown. In a correction, "same payment" removes the entry with `POST /v1/entries/:id/void`. The Android app keeps no figure to send later. Without a connection the line, its figures and its question stay on the screen, and the same answer can be sent again. When an answer was lost, the next try is told `ALREADY_DONE`. A correction has no key, so the app looks in the ledger for the entry that replaced the old one.

### On the iPhone

`LineEditor` in `LedgerCore` does the same with a third target, an entry. A 409 `SAME_PAYMENT` puts its entries in `alike`, and `lock()` then does nothing until the person answers. The outbox holds pages and no entries, so a payment that meets the question stays on its screen and is never sent again by itself. After a lost correction the app looks through the whole list for the entry with `correctsEntryId`, also before "same payment" removes the old entry, because the server would remove an entry that is replaced already.

## Accountant requests

`help_requests`: workspace, country, language, tax year, question, state (`open`, `offered`, `accepted`, `closed`). `accountants`: name, country, licence, issuer, checked by, checked on, sample mark. `rule_signatures`: accountant, country, tax year, version, SHA-256 of the file, day. The panel's role reads requests through functions that also write the staff log. `suggestions_away`: tax year and suggestion, append only. A request also keeps whom the person turned down, so nobody is offered twice. The words of a question go when its owner closes the account, and the team no longer sees them once a request is closed.

## Reminders

`reminder_settings`: days ahead, and which ways are on. `calendar_links`: the hash of the secret. `outbox`: person, way, duty, date, days ahead, state (`waiting`, `staged`, `sent`, `failed`), unique on the first five. One job each hour fills it for the dates that are near. The calendar file holds the duty, the date and the source, and no amount.

## Exchange rates

`published_rates`: source, base, quote, day, rate as an exact decimal, and when it was fetched. No tenant and no person. Rows are never changed. The same figure again adds nothing, and a figure the source put right is a new row that counts from then on.

`rate_reads`: when each source may be asked next. The keeper role takes a turn with `app.rates_take` and stores with `app.rates_add`, all of a feed or none. The next try is put off six hours before anything is asked, so a server that keeps starting again does not keep asking. After a good answer the next turn is 16:00 UTC, once the European Central Bank has published.

`rate-feeds.ts` reads both feeds without a new package: https and two fixed addresses, no redirect, 20 seconds, 2 MB. A file of another shape, a figure that is not a plain decimal above zero or a wrong day refuses the whole feed. The log gets counts and a reason in our own words. A currency not in our list is left out and counted. The Treasury's names map to codes in a table, and names that could mean two currencies are not in it.

The first time, and after a pause of a day and a half, the server asks for 90 days of the European Central Bank and 460 days of the Treasury. Otherwise for the newest day, and for 130 days.

`offerRate` in `packages/domain` works the offer out with whole numbers. The daily source comes first. The rate is rounded once, half away from zero, to ten decimals, the most an entry takes. Under four digits that count, nothing is offered, because the rounding would show. Both sides of a daily rate are of one day. The Treasury can put one currency right inside a quarter, so there each side takes its newest and the older day is named.

`GET /v1/rates?from=&to=&day=` answers with `offer` or with null and a `reason`.

On both phones the state behind the screens asks, not the view: `Desk.findRate` and `LineEditor.findRate`. They ask only when a rate has to be typed, so not for an entry that keeps its currency and day, and not in the sample. The offer stands on the line with the currency and day it was asked for. A change of either takes it away, and an answer that comes after such a change is dropped. An error or no connection is not told, because the person can type anyway. The button fills the three fields and goes once they hold the offer. Confirming goes the same way as for a typed rate.
