/** Makes the database and brings its tables up to date, as the owner, then ends: npm run db:prepare */
import { prepareDatabase } from "./src/index.ts";

await prepareDatabase(process.env.LEDGER_DATABASE ?? "ledger_local");
