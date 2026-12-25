import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { sample, words } from "./build.ts";

const root = new URL("../", import.meta.url), read = (f: string) => readFileSync(new URL(f, root), "utf8");
const kotlin = ["core/src/main/", "app/src/main/"].flatMap((d) => readdirSync(new URL(d, root), { recursive: true }).map(String).filter((f) => f.endsWith(".kt")).map((f) => ({ f, text: read(d + f) })));
const en = words("en"), ar = words("ar");

test("both languages have the same words, with the same gaps to fill", () => {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(ar).sort());
  const gaps = (s: string) => [...new Set([...s.matchAll(/\{\w+\}/g)].map(String))].sort();
  for (const [k, v] of Object.entries(en)) { assert.ok(v && ar[k], k); if (!k.startsWith("cal.days.")) assert.deepEqual(gaps(ar[k]!), gaps(v), k); } // Arabic says one and two days without a number
});
test("every word that a screen asks for exists", () => {
  let asked = 0;
  for (const { f, text } of kotlin) for (const [, key] of text.matchAll(/\bw(?:\.has)?\("([^"]+)"/g)) {
    asked++; const [head, ...rest] = key!.split(/\$\{[^}]*\}|\$\w+/), tail = rest.at(-1);
    assert.ok(tail === undefined ? key! in en : Object.keys(en).some((k) => k.startsWith(head!) && k.endsWith(tail)), `${f}: "${key}"`);
  }
  assert.ok(asked > 100, String(asked));
});
test("no screen has a sentence written into it, so nothing stays in English on an Arabic phone", () => {
  for (const { f, text } of kotlin.filter((x) => x.f.includes("ui/"))) for (const [, s] of text.matchAll(/(?:Txt|Title|Quiet|Small|MainButton|QuietButton|LinkRow|Fact|Notice|Sure)\("([^"$]*[A-Za-z]{2,}[^"$]*)"/g)) assert.fail(`${f}: "${s}"`);
});
test("the phone does no arithmetic with money: amounts stay text", () => {
  for (const { f, text } of kotlin) assert.doesNotMatch(text, /BigDecimal|amount\.toDouble|amount\.toFloat|amount\.toLong|amount\.toInt/, f);
  assert.match(read("core/src/main/kotlin/Models.kt"), /class Money\(val amount: String, val currency: String\)/);
});
test("the sample is one file that asks nobody for anything", async () => { const js = await sample(false); assert.match(js, /globalThis/); assert.doesNotMatch(js, /\bfetch\(|XMLHttpRequest|require\("node:/); });
test("the page of the sample has an https address, because the reader needs crypto.subtle", () => { assert.match(readFileSync(new URL("../../../packages/ai/src/text.ts", import.meta.url), "utf8"), /crypto\.subtle/); assert.match(read("app/src/main/kotlin/SampleWeb.kt"), /loadDataWithBaseURL\("https:/); });
