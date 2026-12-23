import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { MediaType } from "./index.ts";

/**
 * Arabic drawn with ready-shaped glyphs can come back in the order it is painted, last letter
 * first. The library fixes this only when it sees enough plain Arabic letters, so finish the job:
 * turn the run around and put its numbers and Latin words back the right way.
 */
export function paintedToReading(text: string, direction: string): string {
  if (direction === "rtl" || !/[\uFB50-\uFDFF\uFE70-\uFEFC]/.test(text)) return text;
  return [...text].reverse().join("").replace(/[0-9\u0660-\u0669A-Za-z][0-9\u0660-\u0669A-Za-z.,\u066B\u066C/:-]*/g, (run) => [...run].reverse().join(""));
}

/** Rebuilds printed lines from positioned text. Right-to-left lines are read from the right. */
export async function pdfToText(bytes: Uint8Array): Promise<string> {
  const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, verbosity: 0, isEvalSupported: false } as never);
  const pdf = await task.promise;
  const out: string[] = [];
  for (let p = 1; p <= Math.min(pdf.numPages, 30); p++) {
    const page = await pdf.getPage(p);
    const { items } = await page.getTextContent();
    const rows: { y: number; parts: { x: number; w: number; s: string }[] }[] = [];
    for (const item of items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const x = item.transform[4] as number, y = item.transform[5] as number;
      let row = rows.find((r) => Math.abs(r.y - y) < 4);
      if (!row) rows.push(row = { y, parts: [] });
      row.parts.push({ x, w: item.width, s: paintedToReading(item.str, item.dir) });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const row of rows) {
      const joined = row.parts.map((q) => q.s).join("");
      const rtl = (joined.match(/[\u0600-\u06FF\uFB50-\uFEFC]/g) ?? []).length > (joined.match(/[A-Za-z]/g) ?? []).length;
      row.parts.sort((a, b) => (rtl ? b.x - a.x : a.x - b.x));
      let line = "", edge: number | null = null;
      for (const part of row.parts) {
        const gap = edge === null ? 0 : rtl ? edge - (part.x + part.w) : part.x - edge;
        line += (gap > 12 ? "   " : gap > 1.2 ? " " : "") + part.s;
        edge = rtl ? part.x : part.x + part.w;
      }
      out.push(line.trimEnd());
    }
  }
  await task.destroy();
  return out.join("\n");
}

/** OCR with the Tesseract command line tool, in English and Arabic. */
export async function imageToText(bytes: Uint8Array): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "ledger-ocr-"));
  try {
    const file = join(dir, "page");
    await writeFile(file, bytes);
    const { stdout } = await promisify(execFile)("tesseract", [file, "stdout", "-l", "eng+ara", "--psm", "6"], { timeout: 60_000, env: { ...process.env, OMP_THREAD_LIMIT: "1" } });
    return stdout.trimEnd();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function toText(mediaType: MediaType, bytes: Uint8Array): Promise<string> {
  if (mediaType === "text/csv") return new TextDecoder("utf-8").decode(bytes);
  return mediaType === "application/pdf" ? pdfToText(bytes) : imageToText(bytes);
}
