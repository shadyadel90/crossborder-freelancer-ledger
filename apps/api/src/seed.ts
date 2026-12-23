import { randomUUID } from "node:crypto";
import type { CountryCode } from "@ledger/domain";
import { type Scope, type createTestDatabase, createWorkspace, withScope } from "@ledger/db";
import { REGION_OF } from "@ledger/files";
import { hashPassword } from "./password.ts";

type Db = Awaited<ReturnType<typeof createTestDatabase>>;

/** Accounts are made here, by the operator. There is no public sign-up endpoint. */
export async function seedAccount(db: Db, country: CountryCode, email: string, password: string, role: "owner" | "viewer" = "owner", tenantId?: string) {
  const scope: Scope = { tenantId: tenantId ?? randomUUID(), regionId: REGION_OF[country], countryCode: country };
  if (!tenantId) await createWorkspace(db.owner, scope);
  await withScope(db.app, scope, { kind: "system" }, async (c) => c.query(
    "INSERT INTO users (tenant_id, region_id, country_code, email, display_name, password_hash, role) VALUES ($1,$2,$3,$4,'Synthetic Person',$5,$6)",
    [scope.tenantId, scope.regionId, country, email, await hashPassword(password), role]));
  return { scope, email };
}
