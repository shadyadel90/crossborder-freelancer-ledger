import { type Algorithm, hash, verify } from "@node-rs/argon2";
import { Bulkhead } from "@ledger/files/bulkhead";
import { COMMON } from "./common-passwords.ts";
import { Refused } from "./http.ts";

const OPTIONS = { algorithm: 2 as Algorithm.Argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

/** Hashing is slow on purpose, so a burst of sign-ins could take every worker. */
const gate = new Bulkhead();
export const hashPassword = (password: string) => gate.run(() => hash(password, OPTIONS));

/** Refuses a password that many people use, and one with no letters beyond the email name and the product's name. */
export function refuseCommon(password: string, email: string): void {
  const typed = password.normalize("NFKC").toLowerCase(), letters = typed.replace(/[^\p{L}]/gu, "");
  const own = ["keepside", ...email.slice(0, email.lastIndexOf("@")).normalize("NFKC").toLowerCase().split(/[^\p{L}]+/u).filter(Boolean)].sort((a, b) => b.length - a.length);
  if (COMMON.has(typed) || (letters && !own.reduce((rest, word) => rest.replaceAll(word, ""), letters))) throw new Refused(422, "COMMON_PASSWORD", "This password is easy to guess. Choose another one");
}

let decoy: Promise<string> | null = null;
/** Takes the same time whether or not the account exists. */
export async function checkPassword(stored: string | null, password: string): Promise<boolean> {
  const against = stored ?? await (decoy ??= hashPassword("no such account"));
  const ok = await gate.run(() => verify(against, password));
  return ok && stored !== null;
}
