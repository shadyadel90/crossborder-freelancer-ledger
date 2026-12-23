import { access, constants, mkdir } from "node:fs/promises";
import type { FastifyInstance } from "fastify";
import type pg from "pg";

/** `/healthz` says that the process answers. `/readyz` says that it can do its work, and names the part that cannot. */
export function healthRoutes(app: FastifyInstance, parts: { app: pg.Pool; extractor: pg.Pool; storageDir: string }): void {
  const within = <T>(work: Promise<T>) => { let timer: NodeJS.Timeout; return Promise.race([work, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error("too slow")), 2_000); })]).finally(() => clearTimeout(timer)); };
  const checks: Record<string, () => Promise<unknown>> = {
    // A table from the newest migration it needs, so a server that is ahead of its database is not sent any work.
    database: () => parts.app.query("SELECT reading_id FROM documents LIMIT 0"),
    reader: () => parts.extractor.query("SELECT 1"),
    storage: async () => { await mkdir(parts.storageDir, { recursive: true }); await access(parts.storageDir, constants.W_OK); },
  };
  app.get("/healthz", () => ({ ok: true }));
  app.get("/readyz", async (_request, reply) => {
    const parts = Object.fromEntries(await Promise.all(Object.entries(checks).map(async ([name, check]) => [name, await within(check()).then(() => true, () => false)] as const)));
    const ok = Object.values(parts).every(Boolean);
    return reply.status(ok ? 200 : 503).send({ ok, parts });
  });
}
