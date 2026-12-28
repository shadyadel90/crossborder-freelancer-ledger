import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ar } from "../src/ar.ts";
import { en } from "../src/en.ts";

/** The phone's own sentence stays where the web's is about its sample file, or about a form or a field that the phone does not have. */
const OWN = new Set(["err.UNKNOWN_TYPE", "check.note", "err.OFFLINE", "err.BAD_RATE_DATE"]);

/** Names from before the web page had these sentences. The Android app asks for them by the same names. */
const WEB: Record<string, string> = {
  "auth.signup": "up.title",
  "auth.signin": "in.title",
  "auth.recover": "back.title",
  "auth.invited": "join.have",
  "auth.name": "up.name",
  "auth.email": "in.email",
  "auth.password": "in.password",
  "auth.password.new": "back.password",
  "auth.password.rule": "up.password.hint",
  "auth.country.note": "up.country.hint",
  "auth.invite.code": "join.code",
  "auth.invite.note": "join.why",
  "code.note": "code.why",
  "docs.deleted": "docs.gone",
  "docs.page": "docs.of",
  "line.rate.value": "rate.rate",
  "line.rate.source": "rate.source",
  "line.rate.reason": "rate.reason",
  "check.checked": "ledger.checked",
  "check.question": "ledger.question",
  "account.title": "acct.title",
  "account.password": "acct.change",
  "account.password.current": "acct.current",
  "account.invite": "people.invite",
  "account.invite.note": "people.why",
  "account.signout": "acct.out",
  "account.close": "acct.close",
};

test("the iPhone app says what the web page says", () => {
  const source = readFileSync(new URL("../../../mobile/ios/Ledger/Sources/LedgerCore/Text/Message.swift", import.meta.url), "utf8");
  const names = new Map([...source.matchAll(/case (\w+) = "([^"]+)"/g)].map((m) => [m[1]!, m[2]!]));
  const read = (s: string) => JSON.parse(`"${s.replace(/\\u\{(\w+)\}/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))}"`) as string;
  let shared = 0;
  for (const [, name, english, arabic] of source.matchAll(/case \.(\w+): \(\s*"((?:[^"\\]|\\.)*)",\s*"((?:[^"\\]|\\.)*)"/g)) {
    const own = names.get(name!)!, key = WEB[own] ?? own;
    if (!(key in en) || OWN.has(key)) continue;
    shared += 1;
    assert.deepEqual([read(english!), read(arabic!)], [en[key as keyof typeof en], ar[key as keyof typeof ar]], key);
  }
  assert.ok(shared > 90, `only ${shared} sentences are shared`);
});

test("the iPhone app has the currencies of the server", () => {
  const swift = readFileSync(new URL("../../../mobile/ios/Ledger/Sources/LedgerCore/Model/Currencies.swift", import.meta.url), "utf8");
  const table = JSON.parse(readFileSync(new URL("../../domain/rules/currencies.json", import.meta.url), "utf8"));
  assert.deepEqual([...swift.matchAll(/"([A-Z]{3})"/g)].map((m) => m[1]), Object.keys(table));
});
