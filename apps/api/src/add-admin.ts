/** Adds a person who runs the service: npm run admin:add -- name@example.test "Their name" [support] */
import { openDatabase } from "@ledger/db";
import { newCode } from "./accounts.ts";
import { hashPassword } from "./password.ts";

const [email, name, role = "admin"] = process.argv.slice(2);
if (!email || !name || !["admin", "support"].includes(role)) { console.error('Use: npm run admin:add -- name@example.test "Their name" [support]'); process.exit(1); }
const db = await openDatabase(process.env.LEDGER_DATABASE ?? "ledger_local"), password = newCode();
try {
  await db.owner.query("SELECT app.staff_add($1, $2, $3, $4)", [email, name, role, await hashPassword(password)]);
  console.log(`Added ${email} as ${role}. First password, shown once: ${password}\nThey choose their own at the first sign-in, on /admin`);
} finally { await db.close(); }
