import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Worker } from "node:worker_threads";
import { Bulkhead, Busy } from "./bulkhead.ts";
import { type MediaType, Unreadable } from "./index.ts";

const unreadable = () => new Unreadable("This file cannot be opened. It may be broken or locked with a password");
const tooMuch = () => new Unreadable("This file takes too much time or memory to open");
/** The program ran and gave up on the file, or was stopped at its limit. When it could not be started at all, that is our problem and not the file's. */
const gaveUp = (error: unknown) => typeof (error as { code?: unknown }).code === "number" || (error as { killed?: unknown }).killed === true;

/** Programs that open strangers' files get what they need to start, and none of the server's keys. */
const programEnv = (extra: Record<string, string> = {}): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(["PATH", "HOME", "LANG", "TESSDATA_PREFIX"].flatMap((k) => (process.env[k] === undefined ? [] : [[k, process.env[k]]]))), ...extra,
});

/** Apart from the gate for PDFs, because a failed picture asks how many pages there are. */
const programs = new Bulkhead(2, 8);
const run = (program: string, args: string[], timeout: number, env = programEnv()) => programs.run(() => promisify(execFile)(program, args, { timeout, env }));

export interface PdfLimits { readonly timeoutMs?: number; readonly memoryMb?: number }
const gate = new Bulkhead(2, 8);

/** Opens a PDF in a thread of its own, which is stopped when it takes too long or too much memory. */
const inWorker = <T>(job: "text" | "pages", bytes: Uint8Array, { timeoutMs = 20_000, memoryMb = 512 }: PdfLimits = {}): Promise<T> => gate.run(async () => {
  const worker = new Worker(new URL("./pdf-worker.ts", import.meta.url), { workerData: { job, bytes }, env: {}, resourceLimits: { maxOldGenerationSizeMb: memoryMb } });
  let timer: NodeJS.Timeout | undefined, watch: NodeJS.Timeout | undefined;
  try {
    return await new Promise<T>((done, fail) => {
      timer = setTimeout(() => fail(tooMuch()), timeoutMs);
      // `resourceLimits` does not count unpacked streams, which live outside the heap. A thread that has ended has no figures.
      watch = setInterval(() => { worker.getHeapStatistics().then((h) => { if (h.external_memory > memoryMb * 1024 * 1024) fail(tooMuch()); }, () => {}); }, 100);
      worker.on("message", (m: { value: T } | { unreadable: string }) => ("unreadable" in m ? fail(new Unreadable(m.unreadable)) : done(m.value)));
      worker.on("error", (error) => fail((error as { code?: unknown }).code === "ERR_WORKER_OUT_OF_MEMORY" ? tooMuch() : error));
      worker.on("exit", () => fail(tooMuch()));
    });
  } finally {
    clearTimeout(timer);
    clearInterval(watch);
    await worker.terminate();
  }
});

export const pdfToText = (bytes: Uint8Array, limits?: PdfLimits) => inWorker<string>("text", bytes, limits);
export const pageCount = (bytes: Uint8Array, limits?: PdfLimits) => inWorker<number>("pages", bytes, limits);

/** One page of a PDF as a PNG, drawn by Poppler in a process of its own. Null when there is no such page. */
export async function pageImage(bytes: Uint8Array, page: number, timeoutMs = 30_000): Promise<Buffer | null> {
  const dir = await mkdtemp(join(tmpdir(), "ledger-page-"));
  try {
    const file = join(dir, "page.pdf");
    await writeFile(file, bytes, { mode: 0o600 });
    await run("pdftoppm", ["-r", "110", "-png", "-singlefile", "-f", String(page), "-l", String(page), file, join(dir, "out")], timeoutMs);
    return await readFile(join(dir, "out.png"));
  } catch (error) {
    if (error instanceof Busy) throw error;
    if ((error as { code?: unknown }).code === "ENOENT" && String((error as { path?: string }).path).endsWith("out.png")) return null;
    if (page > (await pageCount(bytes))) return null;
    throw gaveUp(error) ? unreadable() : error;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** OCR with the Tesseract command line tool, in English and Arabic. */
export async function imageToText(bytes: Uint8Array, timeoutMs = 60_000): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "ledger-ocr-"));
  try {
    const file = join(dir, "page");
    await writeFile(file, bytes);
    const { stdout } = await run("tesseract", [file, "stdout", "-l", "eng+ara", "--psm", "6"], timeoutMs, programEnv({ OMP_THREAD_LIMIT: "1" }));
    return stdout.trimEnd();
  } catch (error) {
    throw gaveUp(error) ? unreadable() : error;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function toText(mediaType: MediaType, bytes: Uint8Array, limits?: PdfLimits): Promise<string> {
  const text = mediaType === "text/csv" ? new TextDecoder("utf-8").decode(bytes) : await (mediaType === "application/pdf" ? pdfToText(bytes, limits) : imageToText(bytes));
  return text.replaceAll("\0", ""); // the database cannot store it, and it says nothing
}
