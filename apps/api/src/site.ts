import { readFile, readdir } from "node:fs/promises";
import type { FastifyInstance } from "fastify";

const TYPES: Record<string, string> = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", woff2: "font/woff2" };
/** Scripts and styles only from this server, nothing in a frame, nothing sent anywhere else. Widths in the charts are style attributes. */
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; font-src 'self'; img-src 'self' blob:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
/** The demo is one file with everything inside, so its own page allows that and no network at all. */
export const DEMO_POLICY = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data:; base-uri 'none'; frame-ancestors 'none'";

/** Serves the built web app, and the demo page beside it. The files are read once, by name, so no path from a request reaches the disk. */
export async function siteRoutes(app: FastifyInstance, folders: { web: URL; demo?: URL }, secure = false): Promise<void> {
  const common = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cross-origin-opener-policy": "same-origin", ...(secure ? { "strict-transport-security": "max-age=31536000" } : {}) };
  for (const name of await readdir(folders.web)) {
    const type = TYPES[name.split(".").at(-1)!];
    if (!type) continue;
    const bytes = await readFile(new URL(name, folders.web)), page = name.endsWith(".html");
    app.get(name === "index.html" ? "/" : name === "admin.html" ? "/admin" : `/${name}`, (_request, reply) => reply.headers({ ...common, "content-type": type, "cache-control": page ? "no-cache" : "public, max-age=31536000, immutable", ...(page ? { "content-security-policy": POLICY } : {}) }).send(bytes));
  }
  const demo = folders.demo && await readFile(new URL("index.html", folders.demo)).catch(() => null);
  if (demo) app.get("/demo", (_request, reply) => reply.headers({ ...common, "content-type": TYPES.html!, "content-security-policy": DEMO_POLICY }).send(demo));
}
