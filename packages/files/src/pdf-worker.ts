import { parentPort, workerData } from "node:worker_threads";
import { Unreadable } from "./index.ts";
import { pageCount, pdfToText } from "./pdf.ts";

/** One file, one answer. Any other error ends the thread and reaches the caller as it is. */
const { job, bytes } = workerData as { job: "text" | "pages"; bytes: Uint8Array };
try {
  parentPort!.postMessage({ value: await (job === "text" ? pdfToText : pageCount)(bytes) });
} catch (error) {
  if (!(error instanceof Unreadable)) throw error;
  parentPort!.postMessage({ unreadable: error.message });
}
