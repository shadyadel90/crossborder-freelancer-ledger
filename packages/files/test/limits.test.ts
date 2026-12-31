import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { Busy } from "../src/bulkhead.ts";
import { Unreadable } from "../src/index.ts";
import { imageToText, pageCount, pageImage, toText } from "../src/to-text.ts";

/** One very tall page that draws whatever this content says. Text outside the page would be left out. */
function pdf(content: Buffer, filter = ""): Uint8Array {
  const parts: Buffer[] = [Buffer.from("%PDF-1.4\n")], at: number[] = [];
  const size = () => parts.reduce((n, p) => n + p.length, 0);
  const object = (...body: (string | Buffer)[]) => { at.push(size()); parts.push(Buffer.from(`${at.length} 0 obj\n`), ...body.map((b) => Buffer.from(b)), Buffer.from("\nendobj\n")); };
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 2000000] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>");
  object(`<< /Length ${content.length} ${filter} >>\nstream\n`, content, "\nendstream");
  object("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const table = size();
  parts.push(Buffer.from(`xref\n0 6\n0000000000 65535 f \n${at.map((a) => `${String(a).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`));
  return new Uint8Array(Buffer.concat(parts));
}
/** Every piece on a line of its own, which is the slowest page to put back together. */
const pieces = (n: number) => pdf(Buffer.from(`BT /F1 10 Tf\n${Array.from({ length: n }, (_, i) => `1 0 0 1 10 ${i * 5} Tm (a) Tj`).join("\n")}\nET`));

/** Runs the work and gives back what it ended with and the longest time a 50 ms timer had to wait. */
async function watched(work: () => Promise<unknown>) {
  let last = performance.now(), longest = 0;
  const started = last, beat = () => { const t = performance.now(); longest = Math.max(longest, t - last); last = t; };
  const timer = setInterval(beat, 50);
  const end = await work().catch((e: unknown) => e);
  await new Promise((r) => setTimeout(r, 60));
  beat();
  clearInterval(timer);
  return { end, longest, took: performance.now() - started };
}

test("a page with very many pieces of text leaves the server free, and ends", async () => {
  const file = pieces(200_000);
  const { end, longest, took } = await watched(() => toText("application/pdf", file));
  assert.ok(end instanceof Unreadable, String(end).slice(0, 200));
  assert.ok(longest < 1_000, `the timer waited ${Math.round(longest)} ms`);
  assert.ok(took < 25_000, `took ${Math.round(took)} ms`);
});
test("a file that takes too long is stopped", async () => {
  const { end, took } = await watched(() => toText("application/pdf", pieces(200_000), { timeoutMs: 100 }));
  assert.ok(end instanceof Unreadable && /too much time/.test(end.message));
  assert.ok(took < 3_000, `took ${Math.round(took)} ms`);
});
test("a small file that unpacks to a very large one is stopped by its memory", async () => {
  const file = pdf(deflateSync(Buffer.alloc(400 * 1024 * 1024, " ")), "/Filter /FlateDecode");
  assert.ok(file.length < 1024 * 1024);
  const { end } = await watched(() => toText("application/pdf", file, { memoryMb: 64 }));
  assert.ok(end instanceof Unreadable && /too much time or memory/.test(end.message), String(end).slice(0, 200));
});
test("an ordinary PDF is read as before, and a damaged one is unreadable", async () => {
  const whole = new Uint8Array(readFileSync(new URL("../../../evals/fixtures/d08-statement-gbp.pdf", import.meta.url)));
  assert.equal(await pageCount(whole), 1);
  assert.match(await toText("application/pdf", whole), /GBP/);
  for (const open of [() => pageCount(whole.slice(0, 300)), () => toText("application/pdf", whole.slice(0, 300))]) await assert.rejects(open, Unreadable);
});
test("a PDF that opens and has a damaged page is unreadable, and not our mistake", async () => {
  const file = new Uint8Array(Buffer.from(Buffer.from(pdf(Buffer.from("BT ET"))).toString("latin1").replace("[3 0 R]", "[9 0 R]"), "latin1"));
  assert.equal(await pageCount(file), 1);
  await assert.rejects(toText("application/pdf", file), Unreadable);
});
test("a program that never ends is stopped, and the file is unreadable", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ledger-programs-")), path = process.env.PATH;
  try {
    for (const name of ["tesseract", "pdftoppm"]) { await writeFile(join(dir, name), "#!/bin/sh\nexec sleep 20\n"); await chmod(join(dir, name), 0o755); }
    process.env.PATH = `${dir}:${path}`;
    const whole = new Uint8Array(readFileSync(new URL("../../../evals/fixtures/d08-statement-gbp.pdf", import.meta.url)));
    await assert.rejects(imageToText(new Uint8Array([1]), 200), Unreadable);
    await assert.rejects(pageImage(whole, 1, 200), Unreadable);
  } finally {
    process.env.PATH = path;
    await rm(dir, { recursive: true, force: true });
  }
});
test("the programs that open files do not get the server's keys", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ledger-programs-")), path = process.env.PATH;
  try {
    // Stand-ins that answer with the settings they were given.
    await writeFile(join(dir, "tesseract"), "#!/bin/sh\nenv\n");
    await writeFile(join(dir, "pdftoppm"), "#!/bin/sh\nfor last; do :; done\nenv > \"$last.png\"\n");
    for (const name of ["tesseract", "pdftoppm"]) await chmod(join(dir, name), 0o755);
    process.env.PATH = `${dir}:${path}`;
    process.env.LEDGER_TEST_KEY = "synthetic-key";
    for (const seen of [await imageToText(new Uint8Array([1])), String(await pageImage(new Uint8Array([1]), 1))]) {
      // Compared as yes or no, so that a failure does not print the settings.
      assert.ok(/^PATH=/m.test(seen), "the program got its path");
      assert.ok(!seen.includes("synthetic-key"), "the program got a key of the server");
    }
  } finally {
    process.env.PATH = path;
    delete process.env.LEDGER_TEST_KEY;
    await rm(dir, { recursive: true, force: true });
  }
});
test("a burst of page pictures and readings runs two programs at a time, and turns the rest away as busy", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ledger-programs-")), path = process.env.PATH, log = join(dir, "log");
  try {
    // Slow stand-ins that note when they start and end.
    const slow = `echo start >> "${log}"\nsleep 0.2\necho end >> "${log}"\n`;
    await writeFile(join(dir, "tesseract"), `#!/bin/sh\n${slow}echo text\n`);
    await writeFile(join(dir, "pdftoppm"), `#!/bin/sh\nfor last; do :; done\n${slow}echo picture > "$last.png"\n`);
    for (const name of ["tesseract", "pdftoppm"]) await chmod(join(dir, name), 0o755);
    process.env.PATH = `${dir}:${path}`;
    const file = new Uint8Array([1]);
    const ends = await Promise.allSettled(Array.from({ length: 20 }, () => [pageImage(file, 1), imageToText(file)]).flat());
    const refused = ends.flatMap((e) => (e.status === "rejected" ? [e.reason] : []));
    let now = 0, most = 0;
    for (const line of (await readFile(log, "utf8")).trim().split("\n")) most = Math.max(most, now += line === "start" ? 1 : -1);
    assert.equal(most, 2);
    assert.equal(refused.length, 30); // two run and eight wait
    assert.ok(refused.every((e) => e instanceof Busy), String(refused[0]));
    assert.equal(await imageToText(file), "text"); // the next one gets its turn
  } finally {
    process.env.PATH = path;
    await rm(dir, { recursive: true, force: true });
  }
});
