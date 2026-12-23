/** Stops calling a provider that keeps failing, then lets one trial call through. */
export class CircuitBreaker {
  #failures = 0;
  #openedAt: number | null = null;
  #trial = false;
  readonly threshold: number;
  readonly cooldownMs: number;
  readonly now: () => number;

  constructor(threshold = 3, cooldownMs = 30_000, now: () => number = Date.now) {
    this.threshold = threshold;
    this.cooldownMs = cooldownMs;
    this.now = now;
  }

  get state(): "closed" | "open" | "half-open" {
    if (this.#openedAt === null) return "closed";
    return this.now() - this.#openedAt >= this.cooldownMs ? "half-open" : "open";
  }

  /** Claims the right to make one call. */
  allow(): boolean {
    const state = this.state;
    if (state === "closed") return true;
    if (state === "open" || this.#trial) return false;
    this.#trial = true;
    return true;
  }

  success(): void {
    this.#failures = 0;
    this.#openedAt = null;
    this.#trial = false;
  }

  failure(): void {
    this.#failures += 1;
    if (this.#trial || this.#failures >= this.threshold) this.#openedAt = this.now();
    this.#trial = false;
  }
}
