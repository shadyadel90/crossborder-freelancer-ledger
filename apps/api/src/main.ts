/** Runs the server on this machine, on a database that is still there next time. */
import { printedSecret } from "@ledger/db";
import { providersFromEnv } from "@ledger/ai/live";
import { connectDatabase } from "@ledger/db";
import { buildServer } from "./server.ts";
import { createLog } from "./log.ts";
import { sweepDaily } from "./keep.ts";
import { siteRoutes } from "./site.ts";

const log = createLog();
// Whoever gets into this process must not find a login that passes every row rule.
if (process.env.LEDGER_OWNER_URL) { log("error", "not started", { message: "Take LEDGER_OWNER_URL away from the server. Only npm run db:prepare needs it. Give the server LEDGER_DATABASE_URL" }); process.exit(1); }
const printed = printedSecret(process.env);
if (printed) { log("error", "not started", { message: `${printed} is still the one printed in the repository. Set your own before strangers can reach this server` }); process.exit(1); }
const db = await connectDatabase(process.env.LEDGER_DATABASE ?? "ledger_local");
const providers = providersFromEnv();
const storageDir = process.env.LEDGER_STORAGE ?? new URL("../../../.storage", import.meta.url).pathname;
const server = buildServer({
  app: db.app, extractor: db.extractor, admin: db.admin, providers, secureCookies: process.env.LEDGER_HTTPS === "1", ...(process.env.LEDGER_PROXY ? { trustProxy: process.env.LEDGER_PROXY } : {}), log,
  storageDir,
});
const web = new URL("../../web/dist/", import.meta.url);
await siteRoutes(server, { web, demo: new URL("../../demo/dist/", import.meta.url) }, process.env.LEDGER_HTTPS === "1").catch(() => log("warn", "no web app, build it with npm run web:build"));
const url = await server.listen({ port: Number(process.env.PORT ?? 8787), host: process.env.HOST ?? "127.0.0.1" });
log("info", "started", { url, database: db.name, readers: providers.map((p) => `${p.name} (${p.mode})`) });
const stopSweeping = sweepDaily(db.keeper, storageDir, (r) => { if (r instanceof Error) log("error", "cleaning failed", { name: r.name, message: r.message }); else log(r.missing ? "warn" : "info", "cleaned", { ...r }); });
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, async () => { log("info", "stopping"); stopSweeping(); await server.close(); await db.close(); process.exit(0); });
