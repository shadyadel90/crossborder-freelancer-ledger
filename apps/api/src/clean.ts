/** Deletes what has passed its date, once: npm run clean. The server does the same once a day by itself. */
import { openDatabase } from "@ledger/db";
import { sweep } from "./keep.ts";

const db = await openDatabase(process.env.LEDGER_DATABASE ?? "ledger_local");
try {
  const s = await sweep(db.keeper, process.env.LEDGER_STORAGE ?? new URL("../../../.storage", import.meta.url).pathname);
  console.log(`Deleted ${s.pages} pages past their date, ${s.held} files left in quarantine, ${s.sessions} old sessions, ${s.invitations} old invitations and ${s.attempts} old sign-in counts.`);
} finally { await db.close(); }
