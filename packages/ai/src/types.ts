import type { CountryCode, ProposedFields } from "@ledger/domain";

export interface TenantScope {
  readonly tenantId: string;
  readonly regionId: string;
  readonly countryCode: CountryCode;
}

export interface ProposedLine extends ProposedFields {
  /** Zero-based line of the source text the amount was read from. */
  readonly sourceLine: number | null;
}

export interface Extraction {
  readonly kind: "statement" | "receipt" | "payout";
  readonly issuer: string | null;
  readonly lines: readonly ProposedLine[];
  /** What the reader could not settle and a person must answer. */
  readonly questions: readonly string[];
}

export interface ProviderRequest {
  readonly system: string;
  readonly documentText: string;
  readonly schema: object;
  readonly country: CountryCode;
  /** Present on the single repair attempt. */
  readonly repair?: { readonly previous: string; readonly errors: readonly string[] };
}

export interface ProviderReply {
  readonly text: string;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

/** Whole micro-USD (one millionth of a dollar) per million tokens. */
export interface Price {
  readonly input: bigint;
  readonly output: bigint;
}

export interface Provider {
  readonly name: string;
  readonly model: string;
  readonly mode: "mock" | "live";
  readonly price: Price;
  complete(request: ProviderRequest, signal: AbortSignal): Promise<ProviderReply>;
}

/** What a failed call used: token counts, "unknown" when it may be billed and nobody can say how much, null when nothing is billed. */
export type FailedUsage = Pick<ProviderReply, "inputTokens" | "outputTokens"> | "unknown" | null;

/** `transient` failures move on to the next provider. `invalid-request` is our own bug, so it stops. */
export class ProviderError extends Error {
  override name = "ProviderError";
  readonly kind: "transient" | "auth" | "refused" | "truncated" | "invalid-request";
  readonly usage: FailedUsage;
  constructor(kind: ProviderError["kind"], message: string, usage: FailedUsage = null) {
    super(message);
    this.kind = kind;
    this.usage = usage;
  }
}

export interface TraceStep {
  readonly stage: "input" | "injection" | "cache" | "quota" | "provider" | "validation" | "repair" | "grounding" | "cost" | "result";
  readonly status: "ok" | "warn" | "fail";
  readonly summary: string;
  readonly detail?: Readonly<Record<string, unknown>>;
}
