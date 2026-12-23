import { readdir, rm, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type pg from "pg";
import { RESIDENCY, type Region } from "@ledger/files";

const DAY = 86_400_000;
export interface Swept { pages: number; /** Past their date, but the folder they should be in is not here. Left for a run that can see it. */ missing: number; held: number; sessions: number; invitations: number; attempts: number }

/** Where a page and everything read from it live, as paths that start with this one. */
export const placeOf = (storageDir: string, region: string, key: string) => join(storageDir, RESIDENCY[region as Region].bucket, key);
/** The page, its text and its traces. They share a name, so none is forgotten when a new kind is added beside them. */
export async function removePage(kept: string): Promise<void> {
  const names = await readdir(dirname(kept));
  await Promise.all(names.filter((n) => n === basename(kept) || n.startsWith(`${basename(kept)}.`)).map((n) => rm(join(dirname(kept), n), { force: true })));
}

/**
 * Deletes what has passed its date. The files go first and the row is marked second: if this stops in
 * between, the next run finds the row again. The other way round a file could be forgotten for good.
 */
export async function sweep(keeper: pg.Pool, storageDir: string, now = Date.now()): Promise<Swept> {
  let pages = 0, missing = 0, held = 0, after = ["-infinity", "00000000-0000-0000-0000-000000000000"];
  for (;;) {
    const { rows } = await keeper.query("SELECT document_id, region_id, storage_key, delete_after FROM documents WHERE delete_after < current_date AND state <> 'deleted' AND (delete_after, document_id) > ($1::date, $2::uuid) ORDER BY delete_after, document_id LIMIT 200", after);
    for (const d of rows) {
      // No folder means the wrong disk, not a page that is gone: a sweep never removes the folder. Marking it would forget the file for good.
      try { await removePage(placeOf(storageDir, d.region_id, d.storage_key)); } catch (e) { if ((e as { code?: string }).code !== "ENOENT") throw e; missing++; continue; }
      if ((await keeper.query("SELECT app.page_expired($1) AS done", [d.document_id])).rows[0].done) pages++;
    }
    if (rows.length < 200) break;
    after = [rows.at(-1).delete_after, rows.at(-1).document_id];
  }
  // A file stays in quarantine only when the server stopped in the middle of an upload.
  for (const { quarantine } of Object.values(RESIDENCY)) for (const entry of await readdir(join(storageDir, quarantine), { recursive: true, withFileTypes: true }).catch(() => [])) {
    const path = join(entry.parentPath, entry.name);
    if (entry.isFile() && (await stat(path)).mtimeMs < now - DAY) { await rm(path, { force: true }); held++; }
  }
  const s = (await keeper.query("SELECT sessions::int, invitations::int, attempts::int FROM app.sweep_expired()")).rows[0];
  return { pages, missing, held, ...s };
}
/** Once now and once a day after that. A failed run is tried again the next day. */
export function sweepDaily(keeper: pg.Pool, storageDir: string, tell: (result: Swept | Error) => void): () => void {
  const run = () => sweep(keeper, storageDir).then(tell, (e: Error) => tell(e));
  void run();
  const timer = setInterval(run, DAY);
  timer.unref();
  return () => clearInterval(timer);
}
