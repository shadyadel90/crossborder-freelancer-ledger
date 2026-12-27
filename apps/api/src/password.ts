import { type Algorithm, hash, verify } from "@node-rs/argon2";
import { Bulkhead } from "@ledger/files/bulkhead";

const OPTIONS = { algorithm: 2 as Algorithm.Argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

/** Hashing is slow on purpose, so a burst of sign-ins could take every worker. */
const gate = new Bulkhead();
export const hashPassword = (password: string) => gate.run(() => hash(password, OPTIONS));

let decoy: Promise<string> | null = null;
/** Takes the same time whether or not the account exists. */
export async function checkPassword(stored: string | null, password: string): Promise<boolean> {
  const against = stored ?? await (decoy ??= hashPassword("no such account"));
  const ok = await gate.run(() => verify(against, password));
  return ok && stored !== null;
}
