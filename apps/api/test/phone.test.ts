import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { answersFile, collectAnswers } from "../../../mobile/ios/save-answers.ts";

/** Which fields there are and what kind of value each holds, without the values. The items of a list count as one. */
function shape(value: unknown, path = "", into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) shape(v, `${path}[]`, into);
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) shape(v, `${path}.${k}`, into);
  else into.add(`${path}: ${value === null ? "null" : typeof value}`);
  return into;
}
test("the iPhone app is tested against what the server sends today", async () => {
  for (const [country, answers] of Object.entries(await collectAnswers())) {
    const saved = JSON.parse(await readFile(answersFile(country), "utf8"));
    assert.deepEqual([...shape(JSON.parse(JSON.stringify(answers)))].sort(), [...shape(saved)].sort(), `${country}: run npm run phone:answers and look at what the app does with the change`);
  }
});
