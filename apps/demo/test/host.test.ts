import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { DEMO_POLICY } from "../../api/src/site.ts";

test("both hosts get the same headers, with the policy that our own server uses", async () => {
  const read = (name: string) => readFile(new URL(`../host/${name}`, import.meta.url), "utf8");
  const vercel = JSON.parse(await read("vercel.json")).headers[0].headers.map((h: { key: string; value: string }) => `${h.key}: ${h.value}`);
  const cloudflare = (await read("_headers")).trim().split("\n").slice(1).map((l) => l.trim());
  assert.deepEqual(vercel, cloudflare);
  assert.ok(cloudflare.includes(`Content-Security-Policy: ${DEMO_POLICY}`));
  assert.ok(cloudflare.includes("X-Robots-Tag: noindex"));
});
