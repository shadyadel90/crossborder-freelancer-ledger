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

/** `reserve` must check and count in one step, so parallel requests cannot slip past the limit. */
export interface QuotaStore {
  reserve(scope: TenantScope, limits: QuotaLimits): Promise<boolean>;
  settle(scope: TenantScope, microUsd: bigint, simulated: boolean): Promise<void>;
  read(scope: TenantScope): Promise<Usage>;
}

export const NO_USAGE: Usage = { calls: 0, microUsd: 0n, simulatedMicroUsd: 0n };

export class MemoryQuotaStore implements QuotaStore {
  readonly #rows = new Map<string, Usage>();
  readonly #today: () => string;
  constructor(today: () => string = () => new Date().toISOString().slice(0, 10)) {
    this.#today = today;
  }
  #key(s: TenantScope): string {
    return JSON.stringify([s.tenantId, s.regionId, s.countryCode, this.#today()]);
  }
  async read(scope: TenantScope): Promise<Usage> {
    return this.#rows.get(this.#key(scope)) ?? NO_USAGE;
  }
  async reserve(scope: TenantScope, limits: QuotaLimits): Promise<boolean> {
    const now = this.#rows.get(this.#key(scope)) ?? NO_USAGE;
    if (now.calls >= limits.callsPerDay || now.microUsd + now.simulatedMicroUsd >= limits.microUsdPerDay) return false;
    this.#rows.set(this.#key(scope), { ...now, calls: now.calls + 1 });
    return true;
  }
  async settle(scope: TenantScope, microUsd: bigint, simulated: boolean): Promise<void> {
    const now = this.#rows.get(this.#key(scope)) ?? NO_USAGE;
    this.#rows.set(this.#key(scope), simulated
      ? { ...now, simulatedMicroUsd: now.simulatedMicroUsd + microUsd }
      : { ...now, microUsd: now.microUsd + microUsd });
  }
}
