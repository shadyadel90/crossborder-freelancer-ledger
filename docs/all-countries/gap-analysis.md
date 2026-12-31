# Gap analysis

Read from the code at `7a52998` on 27 December 2026.

| Asked for | Before this work | Plan |
|---|---|---|
| All countries | Three, with invented rates | Levels, files, batches: ADR 0030 to 0032, 0034 |
| All currencies | 11, and three home currencies | ADR 0039 |
| What to pay, by each law | Bands on profit only | ADR 0031, 0032 |
| When to pay | Dates for three countries, sourced | The same field in every file |
| First suggestions | None | ADR 0036 |
| A real accountant | An invited reader, one email for one client | ADR 0037. One accountant with many clients is still open |
| Reminders on phone, web, email | Worked out and shown, never sent | ADR 0038 |
| Exchange rates | Typed by hand | ADR 0035. Done in the server, on the web, Android and the iPhone. The sample in the Android app has none |
| Dashboard across countries | One table of three rows | ADR 0040 |
| Put a wrong entry right | The server could. Screens changed only the amount | Done on the web: any field, the rate too, and removing an entry. Done on Android and the iPhone as well |
| The same payment on two pages | Counted twice without a word | ADR 0025. Done in the server, the database, the web, Android and the iPhone |
| An old year keeps its rules | One pack for every year | ADR 0026 |
| Hosting, stores, real sending | Not done | Waits for the owner's accounts |

## Known limits that stay

- An official page can be read wrongly. No accountant has checked any country.
- 198 countries have no figure yet. Of the 45 that do, 37 leave out something that matters, and each file says what.
- Some official pages of one country do not agree, as in Uganda and Czechia. [Tax sources](../tax-sources.md) names them.
- Exchange rates go back 90 days for the daily source and about 15 months for the quarterly one, counted from the first time the server asked. An older entry is typed by hand.
- Cuba and Syria get no offer from the quarterly source, because its names there can mean two currencies.
- Weekend rules know Saturday and Sunday. Countries with another weekend keep the plain date and say so.
- Backups, the owner login of the server and a second factor for the team are proposed in ADR 0027 to 0029 and are not part of this plan.
