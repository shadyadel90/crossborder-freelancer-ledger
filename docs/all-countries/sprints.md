# Sprints

Each line is one small pull request with its tests. A sprint ends when its lines are on `main`. There are no dates, because the work runs on a weekly allowance.

| Sprint | Pull requests | Done when |
|---|---|---|
| 1. The engine | Plan and ADRs. Engine, file format, loader, Egypt 2026. The app uses the files: levels, all currencies, own percentage, choice of scheme | Egypt shows sourced figures, with worked examples as tests |
| 2. Five more countries | UK and US. UAE, Saudi Arabia and Germany | Each has a source for every rate, or a lower level |
| 3. The ledger is right | Correct and remove on screen. Ask about the same payment. Stale text. The same on Android, then on the iPhone | A wrong entry can be put right in every app |
| 4. All countries | Every country at least at the basic level. Then batches of about 12, in order of how many freelancers are likely there | The script counts every country at one of the three levels |
| 4, so far | Four batches. 45 countries have a figure, 8 `official` and 37 `estimate`. 198 are `basic` | The next batch starts from the list at the end of [tax sources](../tax-sources.md) |
| 5. Suggestions and an accountant | Suggestions. Requests, the team's list, signatures. Countries page in the panel | A staged request goes from question to a reader in the workspace |
| 6. Reminders and rates | Calendar. Web notices and outbox. Exchange rates on the server and the web, then on the phones | A calendar app follows the address, and nothing is sent without settings |
| 7. The phones | Android: the same features and notices on the phone. iPhone: the same, after pull request 52 | Both build in the checks and run against the server |
