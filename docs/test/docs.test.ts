import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";

const root = resolve(import.meta.dirname, "../..");
const walk = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) =>
  ["node_modules", "dist", ".git", ".pgdata", ".storage"].includes(e.name) ? [] : e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]);
const files = walk(".");
const read = (f: string) => readFileSync(join(root, f), "utf8");

test("every test the plan names exists", () => {
  const tests = files.filter((f) => /\.test\.m?ts$|\.test\.mjs$/.test(f)).map(read).join("\n");
  const plan = read("docs/test-plan.md");
  const table = plan.slice(plan.indexOf("## From money rule to test"), plan.indexOf("## Known gaps"));
  const named = [...table.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
  assert.ok(named.length > 30);
  for (const n of named) assert.ok(tests.includes(`test("${n}"`), n);
});
test("every link between documents leads somewhere", () => {
  for (const f of files.filter((x) => x.endsWith(".md"))) {
    for (const [, to] of read(f).matchAll(/\]\((?!https?:|#)([^)#]+)[^)]*\)/g)) assert.ok(existsSync(resolve(root, dirname(f), to!)), `${f} links to ${to}`);
  }
});
test("every package says what it is for", () => {
  for (const dir of ["packages", "apps"]) for (const p of readdirSync(join(root, dir))) assert.ok(existsSync(join(root, dir, p, "README.md")), `${dir}/${p}`);
});
test("every workflow names each action by its full commit, and downloads no \"latest\"", () => {
  for (const f of files.filter((x) => /^\.github\/workflows\/.*\.ya?ml$/.test(x))) {
    const text = read(f);
    for (const [line] of text.matchAll(/uses:.*/g)) assert.match(line, /^uses: [\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/, `${f}: ${line}`);
    assert.doesNotMatch(text, /https?:\/\/\S*\/latest\b/, f);
  }
});
