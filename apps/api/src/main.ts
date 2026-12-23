/** Local server on a throwaway database, with one synthetic account per country. */
import { randomBytes } from "node:crypto";
import { providersFromEnv } from "@ledger/ai/live";
import { createTestDatabase } from "@ledger/db";
import { buildServer } from "./server.ts";
import { seedAccount } from "./seed.ts";

const db = await createTestDatabase("local");
const providers = providersFromEnv();
const server = buildServer({ app: db.app, extractor: db.extractor, providers, storageDir: new URL("../../../.storage", import.meta.url).pathname });
const password = randomBytes(9).toString("base64url");
for (const country of ["EG", "GB", "US"] as const) {
  const a = await seedAccount(db, country, `demo-${country.toLowerCase()}@example.test`, password);
  console.log(`${country}  tenant ${a.scope.tenantId}  ${a.email}`);
}
console.log(`Password for all three, made for this run: ${password}`);
console.log(`Reader: ${providers.map((p) => `${p.name} (${p.mode})`).join(", ")}`);
console.log(await server.listen({ port: Number(process.env.PORT ?? 8787), host: "127.0.0.1" }));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, async () => { await server.close(); await db.close(); process.exit(0); });
