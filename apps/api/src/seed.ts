import type { CountryCode } from "@ledger/domain";
import type { Database } from "@ledger/db";
import { createAccount } from "./accounts.ts";

/** Makes a synthetic account the same way sign-up does. Only this path can add a viewer to a workspace. */
export async function seedAccount(db: Pick<Database, "app">, country: CountryCode, email: string, password: string, role: "owner" | "viewer" = "owner", tenantId?: string) {
  return { ...(await createAccount(db.app, { email, password, name: "Synthetic Person", country, role, ...(tenantId ? { tenantId } : {}) })), email };
}
