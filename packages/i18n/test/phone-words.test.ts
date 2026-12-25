import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ar } from "../src/ar.ts";
import { en } from "../src/en.ts";

/** The phone's own sentence stays where the web's is about its sample file, or about a form or a field that the phone does not have. */
const OWN = new Set(["err.UNKNOWN_TYPE", "check.note", "err.OFFLINE", "err.BAD_RATE_DATE"]);

test("the iPhone app says what the web page says", () => {
  const source = readFileSync(new URL("../../../mobile/ios/Ledger/Sources/LedgerCore/Text/Message.swift", import.meta.url), "utf8");
  const names = new Map([...source.matchAll(/case (\w+) = "([^"]+)"/g)].map((m) => [m[1]!, m[2]!]));
  const read = (s: string) => JSON.parse(`"${s.replace(/\\u\{(\w+)\}/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))}"`) as string;
  let shared = 0;
  for (const [, name, english, arabic] of source.matchAll(/case \.(\w+): \(\s*"((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)"/g)) {
    const key = names.get(name!)!;
    if (!(key in en) || OWN.has(key)) continue;
    shared += 1;
    assert.deepEqual([read(english!), read(arabic!)], [en[key as keyof typeof en], ar[key as keyof typeof ar]], key);
  }
  assert.ok(shared > 90, `only ${shared} sentences are shared`);
});
