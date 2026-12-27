/**
 * Some work is slow on purpose or by nature, so a burst of it could take the whole server. This gate
 * lets a few run at a time, queues a few more, and turns the rest away at once.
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
