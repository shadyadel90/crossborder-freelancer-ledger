/** Makes the database and brings its tables up to date, as the owner, then ends: npm run db:prepare */
import { prepareDatabase, printedSecret } from "./src/index.ts";

const printed = printedSecret(process.env);
if (printed) { console.error(`${printed} is still the one printed in the repository. Set your own before strangers can reach this server.`); process.exit(1); }
await prepareDatabase(process.env.LEDGER_DATABASE ?? "ledger_local");
