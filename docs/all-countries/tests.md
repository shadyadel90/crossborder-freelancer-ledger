# Tests

| What | How |
|---|---|
| Every rule file loads | One test reads the folder. A bad file fails it with the reason |
| Every figure is right | Worked examples in each file, made by hand from the source, run by one test |
| The fourth batch | Norway's limit of a quarter against the law's own words, Malta's steps of social security, and Vietnam at 1 billion and 3 billion of turnover. Examples of whole currencies without cents run through the same test |
| Published files do not change | SHA-256 of each file in a list. A changed file with the same version fails |
| The engine | Total equals its parts for random amounts. A higher profit never lowers what is left, except at a step the law itself has, and those are named in the file |
| Levels | The level is worked out again from the sources and compared with the file |
| Currencies | The code's list equals the table in the database, code by code |
| Old versions | An entry of 2025 keeps its figure when a 2026 file is added |
| Row security | New tables are in the isolation test: another workspace sees nothing |
| Same payment | Two pages with one payment ask. Two equal payments with an answer both count. Each limit is tried just inside and just outside, in the domain package and in the database, and three locks at the same moment let one through |
| Correct, remove and same payment on Android | `CoreTest.kt`: what a correction sends, both answers in all three places, no connection, a lost answer, and a second press. The story against the real server corrects a description, answers one question and removes one entry |
| Correct, remove and same payment on the iPhone | `RightTests.swift` and `StoreTests.swift`: what a correction sends, both answers in all three places, no connection, a lost answer, a second press, and that sending the outbox answers nothing. `ContractTests.swift` reads the question, the answer and a removed entry as the server sends them. The English walk removes one entry |
| Requests | The panel never gets an amount. An accountant comes in only after the owner agrees |
| Reminders | A clock in the test. One message for each date, way and day. Nothing leaves without settings |
| Exchange rates | Two sample answers, written by hand in the shape of the real ones and marked as samples. `offer.test.ts`: age limits, a third currency, rounding, currencies with no and with three decimals. `rates.test.ts`: broken files, who may write, rows that never change, two servers at once, the route. `offer.test.mjs`: the web. `CoreTest.kt` and `LineEditorTests.swift`: filled only on a press, still confirmed by the person, dropped when it comes late, and nothing said without one. Both read an offer saved from the server. The emulator and the walks on the simulated iPhone run with `LEDGER_RATES=off`, so the block on the screen has no walk. No test calls out, and one fails if it tries |
| Screens | Arabic and English, phone and computer, light and dark, axe-core and keyboard, as before |
| Phones | The answers of the server are saved and read by both apps' tests |

A person still has to try: a real phone, a screen reader, and a calendar app following the address.
