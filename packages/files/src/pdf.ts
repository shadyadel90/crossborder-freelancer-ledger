import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { Unreadable } from "./index.ts";

/** Runs only inside `pdf-worker.ts`. A hostile file can make this work endless, so it stays off the server's own thread. */
const MAX_PAGES = 30;
/** Each piece is compared with every line found so far. A crowded statement has a few thousand on a page. */
const MAX_PIECES = 20_000;

/**
 * Arabic drawn with ready-shaped glyphs can come back in the order it is painted, last letter
 * first. The library fixes this only when it sees enough plain Arabic letters, so finish the job:
 * turn the run around and put its numbers and Latin words back the right way.
 */
export function paintedToReading(text: string, direction: string): string {
  if (direction === "rtl" || !/[\uFB50-\uFDFF\uFE70-\uFEFC]/.test(text)) return text;
  return [...text].reverse().join("").replace(/[0-9\u0660-\u0669A-Za-z][0-9\u0660-\u0669A-Za-z.,\u066B\u066C/:-]*/g, (run) => [...run].reverse().join(""));
}

const unreadable = () => new Unreadable("This file cannot be opened. It may be broken or locked with a password");
const opened = <T>(pdf: Promise<T>): Promise<T> => pdf.catch(() => { throw unreadable(); });
/** Rebuilds printed lines from positioned text. Right-to-left lines are read from the right. */
export async function pdfToText(bytes: Uint8Array): Promise<string> {
  const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, verbosity: 0, isEvalSupported: false } as never);
  const pdf = await opened(task.promise);
  const out: string[] = [];
  for (let p = 1; p <= Math.min(pdf.numPages, MAX_PAGES); p++) {
    const { items } = await opened(pdf.getPage(p).then((page) => page.getTextContent()));
    if (items.length > MAX_PIECES) throw new Unreadable("A page of this file holds too much to read");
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

export async function pageCount(bytes: Uint8Array): Promise<number> {
  const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, verbosity: 0, isEvalSupported: false } as never);
  try { return Math.min((await opened(task.promise)).numPages, MAX_PAGES); } finally { await task.destroy(); }
}
