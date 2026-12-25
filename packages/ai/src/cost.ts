import type { Price, ProviderReply, ProviderRequest } from "./types.ts";

/** Integer micro-USD, rounded up so a sum of calls never understates the bill. */
export function costMicroUsd(price: Price, usage: Pick<ProviderReply, "inputTokens" | "outputTokens">): bigint {
  const scaled = BigInt(usage.inputTokens) * price.input + BigInt(usage.outputTokens) * price.output;
  return (scaled + 999_999n) / 1_000_000n;
}

/**
 * What to set aside before a call. It is a guess that errs high: a token for every two bytes sent, and room in the reply for
 * an entry on every line that is not empty, up to the 16,000 tokens a reply may have.
 */
export function holdMicroUsd(price: Price, request: ProviderRequest): bigint {
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  const sent = bytes(request.system) + bytes(JSON.stringify(request.schema)) + bytes(request.documentText)
    + (request.repair ? bytes(request.repair.previous) + bytes(request.repair.errors.join()) : 0);
  const lines = request.documentText.split("\n").filter((l) => l.trim()).length;
  return costMicroUsd(price, { inputTokens: Math.ceil(sent / 2), outputTokens: Math.min(16_000, 400 + 80 * lines) });
}

/** 1,234 micro-USD reads as "$0.001234". */
export function microUsdToText(micro: bigint): string {
  return `$${micro / 1_000_000n}.${(micro % 1_000_000n).toString().padStart(6, "0")}`;
}
