import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { paintedToReading } from "../src/to-text.ts";
import { LIMITS, REGION_OF, RESIDENCY, deleteAfter, inspect, sniff, storageKey } from "../src/index.ts";

const bytes = (...b: number[]) => new Uint8Array(b);
const dir = new URL("../../../evals/fixtures/", import.meta.url);

test("every fixture is recognised by its content", () => {
  for (const f of readdirSync(dir)) assert.ok(inspect(f, new Uint8Array(readFileSync(new URL(f, dir)))).ok, f);
});
test("programs, archives and web pages are refused whatever their name", () => {
  for (const b of [bytes(0x4d, 0x5a, 1), bytes(0x7f, 0x45, 0x4c, 0x46), bytes(0x50, 0x4b, 3, 4), new TextEncoder().encode("<html>,</html>"), bytes(0, 1, 2)]) assert.equal(sniff(b), null);
});
test("name and content must agree", () => {
  assert.deepEqual(inspect("a.pdf", bytes(0xff, 0xd8, 0xff, 0xe0)), { ok: false, refusal: "TYPE_MISMATCH" });
});
test("empty and oversized files are refused", () => {
  assert.deepEqual(inspect("a.csv", bytes()), { ok: false, refusal: "EMPTY" });
  assert.deepEqual(inspect("a.csv", new Uint8Array(LIMITS.bytes + 1)), { ok: false, refusal: "TOO_LARGE" });
});
test("each country's files stay under its region", () => {
  for (const c of ["EG", "GB", "US"] as const) {
    assert.ok(storageKey({ tenantId: "t", regionId: REGION_OF[c], countryCode: c }, "h").startsWith(`${REGION_OF[c]}/t/${c}/`));
    assert.ok(RESIDENCY[REGION_OF[c]].bucket.includes(REGION_OF[c]));
  }
  assert.equal(new Set(Object.values(RESIDENCY).flatMap((r) => Object.values(r))).size, 9);
});
test("retention date is fixed at upload", () => assert.equal(deleteAfter("2026-12-23"), "2032-12-31"));
test("Arabic painted backwards is put in reading order, numbers intact", () => {
  assert.equal(paintedToReading("50.21 \uFEB2\uFEB4\uFEB3", "ltr"), "\uFEB3\uFEB4\uFEB2 50.21");
  assert.equal(paintedToReading("plain 12.50", "ltr"), "plain 12.50");
  assert.equal(paintedToReading("\uFEB3\uFEB2", "rtl"), "\uFEB3\uFEB2");
});
