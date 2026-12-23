/** Runs the server on this machine, on a database that is still there next time. */
import { providersFromEnv } from "@ledger/ai/live";
import { openDatabase } from "@ledger/db";
import { buildServer } from "./server.ts";

const db = await openDatabase(process.env.LEDGER_DATABASE ?? "ledger_local");
const providers = providersFromEnv();
const server = buildServer({
  app: db.app, extractor: db.extractor, providers, secureCookies: process.env.LEDGER_HTTPS === "1",
  storageDir: process.env.LEDGER_STORAGE ?? new URL("../../../.storage", import.meta.url).pathname,
});
console.log(`Database: ${db.name}`);
console.log(`Reader: ${providers.map((p) => `${p.name} (${p.mode})`).join(", ")}`);
console.log(await server.listen({ port: Number(process.env.PORT ?? 8787), host: "127.0.0.1" }));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, async () => { await server.close(); await db.close(); process.exit(0); });
