/** Deletes what has passed its date, once: npm run clean. The server does the same once a day by itself. */
import { connectDatabase } from "@ledger/db";
import { sweep } from "./keep.ts";

const db = await connectDatabase(process.env.LEDGER_DATABASE ?? "ledger_local");
try {
  const s = await sweep(db.keeper, process.env.LEDGER_STORAGE ?? new URL("../../../.storage", import.meta.url).pathname);
  console.log(`Deleted ${s.pages} pages past their date, ${s.held} files left in quarantine, ${s.sessions} old sessions, ${s.invitations} old invitations and ${s.attempts} old sign-in counts.`);
  if (s.missing) { console.error(`${s.missing} pages past their date were left, because their folder is not in this storage. Is LEDGER_STORAGE the same as the server's?`); process.exitCode = 1; }
} finally { await db.close(); }
