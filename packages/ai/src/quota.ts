import type { TenantScope } from "./types.ts";

export interface Usage {
  readonly calls: number;
  readonly microUsd: bigint;
  readonly simulatedMicroUsd: bigint;
}
export interface QuotaLimits {
  readonly callsPerDay: number;
  readonly microUsdPerDay: bigint;
}

/** Money set aside for one call. It remembers its day, because a call that starts before midnight can end after it. */
export interface Hold {
  readonly day: string;
  readonly microUsd: bigint;
  readonly simulated: boolean;
}

/**
 * `reserve` must check, count and add the held cost in one step, so parallel requests cannot slip past the limit. It gives
 * null when the call would pass it. `settle` puts the real cost in the place of the held one, also when the call failed.
 */
export interface QuotaStore {
  reserve(scope: TenantScope, limits: QuotaLimits, microUsd: bigint, simulated: boolean): Promise<Hold | null>;
  settle(scope: TenantScope, hold: Hold, microUsd: bigint): Promise<void>;
  read(scope: TenantScope): Promise<Usage>;
}

export const NO_USAGE: Usage = { calls: 0, microUsd: 0n, simulatedMicroUsd: 0n };

export class MemoryQuotaStore implements QuotaStore {
  readonly #rows = new Map<string, Usage>();
  readonly #today: () => string;
  constructor(today: () => string = () => new Date().toISOString().slice(0, 10)) {
    this.#today = today;
  }
  #key(s: TenantScope, day = this.#today()): string {
    return JSON.stringify([s.tenantId, s.regionId, s.countryCode, day]);
  }
  #add(key: string, calls: number, microUsd: bigint, simulated: boolean): void {
    const now = this.#rows.get(key) ?? NO_USAGE, column = simulated ? "simulatedMicroUsd" : "microUsd";
    this.#rows.set(key, { ...now, calls: now.calls + calls, [column]: now[column] + microUsd });
  }
  async read(scope: TenantScope): Promise<Usage> {
    return this.#rows.get(this.#key(scope)) ?? NO_USAGE;
  }
  async reserve(scope: TenantScope, limits: QuotaLimits, microUsd: bigint, simulated: boolean): Promise<Hold | null> {
    const day = this.#today(), now = this.#rows.get(this.#key(scope, day)) ?? NO_USAGE, spent = now.microUsd + now.simulatedMicroUsd;
    if (now.calls >= limits.callsPerDay || spent >= limits.microUsdPerDay || spent + microUsd > limits.microUsdPerDay) return null;
    this.#add(this.#key(scope, day), 1, microUsd, simulated);
    return { day, microUsd, simulated };
  }
  async settle(scope: TenantScope, hold: Hold, microUsd: bigint): Promise<void> {
    this.#add(this.#key(scope, hold.day), 0, microUsd - hold.microUsd, hold.simulated);
  }
}
