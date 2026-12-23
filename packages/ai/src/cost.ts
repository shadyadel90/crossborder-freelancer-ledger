import type { Price, ProviderReply } from "./types.ts";

/** Integer micro-USD, rounded up so a sum of calls never understates the bill. */
export function costMicroUsd(price: Price, usage: Pick<ProviderReply, "inputTokens" | "outputTokens">): bigint {
  const scaled = BigInt(usage.inputTokens) * price.input + BigInt(usage.outputTokens) * price.output;
  return (scaled + 999_999n) / 1_000_000n;
}

/** 1,234 micro-USD reads as "$0.001234". */
export function microUsdToText(micro: bigint): string {
  return `$${micro / 1_000_000n}.${(micro % 1_000_000n).toString().padStart(6, "0")}`;
}
