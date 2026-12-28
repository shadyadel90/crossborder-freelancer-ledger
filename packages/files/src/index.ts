import { COUNTRIES, type Region } from "@ledger/domain/countries";

/** Upload checks that run before anything reads a file. */
export type MediaType = "application/pdf" | "image/png" | "image/jpeg" | "text/csv";

export const LIMITS = { bytes: 10 * 1024 * 1024, sniff: 512 } as const;

export type Refusal = "EMPTY" | "TOO_LARGE" | "UNKNOWN_TYPE" | "TYPE_MISMATCH";

const starts = (b: Uint8Array, ...sig: number[]) => sig.every((v, i) => b[i] === v);

/** The right kind of file, but it cannot be opened: broken, cut short, or locked with a password. */
export class Unreadable extends Error { override name = "Unreadable"; }

/** Decides the type from the first 512 bytes, never from the name or the browser's claim. */
export function sniff(bytes: Uint8Array): MediaType | null {
  const head = bytes.subarray(0, LIMITS.sniff);
  if (starts(head, 0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  if (starts(head, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(head, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(head, 0x4d, 0x5a) || starts(head, 0x7f, 0x45, 0x4c, 0x46) || starts(head, 0x50, 0x4b)) return null;
  // CSV has no signature: accept clean UTF-8 text with at least one separator.
  if (head.some((c) => c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d)) return null;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(head, { stream: true });
    if (/^\s*</.test(text)) return null;
    return /[,;\t|]/.test(text) ? "text/csv" : null;
  } catch {
    return null;
  }
}

const BY_EXTENSION: Record<string, MediaType> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", csv: "text/csv" };

export function inspect(name: string, bytes: Uint8Array): { ok: true; mediaType: MediaType } | { ok: false; refusal: Refusal } {
  if (bytes.length === 0) return { ok: false, refusal: "EMPTY" };
  if (bytes.length > LIMITS.bytes) return { ok: false, refusal: "TOO_LARGE" };
  const mediaType = sniff(bytes);
  if (!mediaType) return { ok: false, refusal: "UNKNOWN_TYPE" };
  const claimed = BY_EXTENSION[name.toLowerCase().split(".").at(-1) ?? ""];
  if (claimed !== mediaType) return { ok: false, refusal: "TYPE_MISMATCH" };
  return { ok: true, mediaType };
}

/** Years to keep an upload after the end of the calendar year it arrived in. A product setting, not legal advice. */
export function deleteAfter(uploadedOn: string, keepYears = 6): string {
  return `${Number(uploadedOn.slice(0, 4)) + keepYears}-12-31`;
}

export type { Region };

/** Where each region keeps its files and queues. The names are placeholders: nothing is deployed. */
export const RESIDENCY: Readonly<Record<Region, { bucket: string; quarantine: string; queue: string }>> = {
  "eu-central": { bucket: "ledger-eu-central-documents", quarantine: "ledger-eu-central-quarantine", queue: "ledger-eu-central-extract" },
  "me-central": { bucket: "ledger-me-central-documents", quarantine: "ledger-me-central-quarantine", queue: "ledger-me-central-extract" },
  "us-east": { bucket: "ledger-us-east-documents", quarantine: "ledger-us-east-quarantine", queue: "ledger-us-east-extract" },
};
/** The region that holds the data of each country. It is never asked for a code that is not in the list. */
export const regionOf = (country: string): Region => COUNTRIES[country]!.region;

export function storageKey(scope: { tenantId: string; regionId: string; countryCode: string }, sha256: string): string {
  return `${scope.regionId}/${scope.tenantId}/${scope.countryCode}/${sha256}`;
}
