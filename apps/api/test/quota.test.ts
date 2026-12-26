import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { TenantScope } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import { PgQuotaStore } from "../src/quota.ts";
import { seedAccount } from "../src/seed.ts";

let db: Awaited<ReturnType<typeof createTestDatabase>>;
const scopes: TenantScope[] = [];
before(async () => {
  db = await createTestDatabase("quota");
  for (const who of ["a", "b"]) scopes.push((await seedAccount(db, "GB", `${who}@example.test`, "synthetic pass phrase")).scope as TenantScope);
});
after(() => db.close());

test("calls at the same moment share one limit in the database", async () => {
  const quota = new PgQuotaStore(db.extractor), limits = { callsPerDay: 50, microUsdPerDay: 1000n };
  const [a, b] = scopes as [TenantScope, TenantScope];
  const holds = (await Promise.all(Array.from({ length: 12 }, (_, i) => quota.reserve(a, limits, 300n, i % 2 === 0)))).filter((h) => h !== null);
  assert.equal(holds.length, 3, "three times 300 fit in 1000, whichever kind they are");
  const held = await quota.read(a);
  assert.deepEqual([held.calls, held.microUsd + held.simulatedMicroUsd], [3, 900n]);
  assert.ok(await quota.reserve(b, limits, 1000n, false), "another workspace has its own limit");

  await quota.settle(a, holds[0]!, 40n);
  await quota.settle(a, holds[1]!, 0n);
  await quota.settle(a, holds[2]!, 350n);
  const real = await quota.read(a);
  assert.deepEqual([real.calls, real.microUsd + real.simulatedMicroUsd], [3, 390n]);
  assert.ok(await quota.reserve(a, limits, 610n, false), "what was not spent is free again");
  assert.equal(await quota.reserve(a, limits, 0n, false), null, "a used budget stays used");
});
test("the count of calls still holds, and a late call is settled on its own day", async () => {
  const quota = new PgQuotaStore(db.extractor), b = scopes[1]!, before = await quota.read(b);
  const tries = await Promise.all(Array.from({ length: 6 }, () => quota.reserve(b, { callsPerDay: before.calls + 2, microUsdPerDay: 1_000_000n }, 1n, true)));
  assert.equal(tries.filter(Boolean).length, 2);
  await db.owner.query("INSERT INTO ai_usage (tenant_id, region_id, country_code, day, calls, simulated_micro_usd) VALUES ($1,$2,$3,'2026-01-02',1,500)", [b.tenantId, b.regionId, b.countryCode]);
  await quota.settle(b, { day: "2026-01-02", microUsd: 500n, simulated: true }, 20n);
  const { rows } = await db.owner.query("SELECT simulated_micro_usd AS n FROM ai_usage WHERE tenant_id = $1 AND day = '2026-01-02'", [b.tenantId]);
  assert.equal(BigInt(rows[0].n), 20n);
});
