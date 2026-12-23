import { type Algorithm, hash, verify } from "@node-rs/argon2";

const OPTIONS = { algorithm: 2 as Algorithm.Argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

/**
 * Hashing is slow on purpose, so a burst of sign-ins could take every worker. This gate lets a
 * few run at a time, queues a few more, and turns the rest away at once.
 */
export class Bulkhead {
  #running = 0;
  readonly #waiting: (() => void)[] = [];
  readonly #limit: number;
  readonly #queue: number;
  constructor(limit = 4, queue = 32) { this.#limit = limit; this.#queue = queue; }

  async run<T>(work: () => Promise<T>): Promise<T> {
    if (this.#running >= this.#limit) {
      if (this.#waiting.length >= this.#queue) throw new Busy();
      await new Promise<void>((go) => this.#waiting.push(go));
    } else this.#running += 1;
    try {
      return await work();
    } finally {
      const next = this.#waiting.shift();
      if (next) next(); else this.#running -= 1;
    }
  }
}
export class Busy extends Error {}

const gate = new Bulkhead();
export const hashPassword = (password: string) => gate.run(() => hash(password, OPTIONS));

let decoy: Promise<string> | null = null;
/** Takes the same time whether or not the account exists. */
export async function checkPassword(stored: string | null, password: string): Promise<boolean> {
  const against = stored ?? await (decoy ??= hashPassword("no such account"));
  const ok = await gate.run(() => verify(against, password));
  return ok && stored !== null;
}
