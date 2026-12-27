import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { rulesFor } from "@ledger/domain/rules";
import { Ledger, confirmFields, lockEntry, parseRate } from "../src/index.ts";
import type { Actor, FxSnapshot, ProposedFields } from "../src/index.ts";

const human: Actor = { kind: "human", userId: "u1" };
const ai: Actor = { kind: "ai", provider: "mock" };
const at = "2026-12-23T10:00:00Z";
const proposed: ProposedFields = { date: "2026-11-03", description: "Invoice 12", direction: "in", amount: "1000.00", currency: "USD" };
const fx: FxSnapshot = { id: "f", base: "USD", quote: "EGP", ...parseRate("50.00"), source: "SAMPLE", isSample: true, asOf: at, capturedAt: at };
const code = (c: string) => (e: unknown) => (e as { code: string }).code === c;

test("a model cannot confirm and cannot lock", () => {
  assert.throws(() => confirmFields(ai, proposed, proposed, { id: "c", at }), code("HUMAN_REQUIRED"));
  const ok = confirmFields(human, proposed, proposed, { id: "c", at });
  assert.throws(() => lockEntry(ai, ok, fx, { id: "e", at }), code("HUMAN_REQUIRED"));
  assert.throws(() => lockEntry({ kind: "system" }, ok, fx, { id: "e", at }), code("HUMAN_REQUIRED"));
});
test("nothing locks before confirmation", () => {
  assert.throws(() => lockEntry(human, null, fx, { id: "e", at }), code("NOT_CONFIRMED"));
});
test("missing or impossible fields stop at confirmation", () => {
  const bad: [Partial<ProposedFields>, string][] = [
    [{ date: null }, "BAD_DATE"], [{ date: "2026-02-30" }, "BAD_DATE"], [{ date: "2027-01-01" }, "FUTURE_DATE"],
    [{ currency: null }, "BAD_CURRENCY"], [{ currency: "XXX" }, "BAD_CURRENCY"], [{ direction: null }, "BAD_DIRECTION"],
    [{ amount: null }, "BAD_AMOUNT"], [{ amount: "0.00" }, "BAD_AMOUNT"], [{ amount: "12.345" }, "BAD_AMOUNT"], [{ amount: "-5.00" }, "BAD_AMOUNT"],
  ];
  for (const [change, want] of bad) {
    assert.throws(() => confirmFields(human, proposed, { ...proposed, ...change }, { id: "c", at }), code(want), want);
  }
});
test("records which fields the person changed", () => {
  assert.deepEqual(confirmFields(human, proposed, { ...proposed, amount: "900.00" }, { id: "c", at }).edited, ["amount"]);
});
test("a correction replaces the old amount and keeps the old entry", () => {
  const l = new Ledger();
  const first = lockEntry(human, confirmFields(human, proposed, proposed, { id: "c1", at }), fx, { id: "e1", at });
  l.append(first);
  assert.throws(() => { (first as { description: string }).description = "x"; }, TypeError);
  const fixed = lockEntry(human, confirmFields(human, proposed, { ...proposed, amount: "900.00" }, { id: "c2", at }), fx, { id: "e2", at }, "e1");
  l.append(fixed);
  assert.equal(l.history.length, 2);
  assert.equal(l.totals(rulesFor("EG", 2026).rules, 2026).receipts.minor, 4_500_000n);
  assert.throws(() => l.append({ ...fixed, entryId: "e3" }), code("ALREADY_CORRECTED"));
  assert.throws(() => l.append(fixed), code("ENTRY_EXISTS"));
});
test("the domain package imports nothing from outside itself", () => {
  const dir = new URL("../src/", import.meta.url);
  for (const f of readdirSync(dir, { recursive: true }) as string[]) {
    if (!f.endsWith(".ts")) continue;
    for (const m of readFileSync(new URL(f, dir), "utf8").matchAll(/from\s+"([^"]+)"/g)) {
      // The one file that reads the rules from disk. It has its own way in, and nothing else here may lead to it.
      if (f === "rules/files.ts" && m[1] === "node:fs") continue;
      assert.match(m[1]!, /^\.\.?\//, `${f} imports ${m[1]}`);
      assert.doesNotMatch(m[1]!, /files\.ts$/, `${f} imports ${m[1]}`);
    }
  }
});
