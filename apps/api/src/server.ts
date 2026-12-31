import Fastify, { type FastifyInstance } from "fastify";
import { accountRoutes } from "./accounts.ts";
import { adminRoutes } from "./admin.ts";
import { type ServerOptions, createContext } from "./context.ts";
import { documentRoutes } from "./documents.ts";
import { entryRoutes } from "./entries.ts";
import { helpRoutes } from "./help.ts";
import { healthRoutes } from "./health.ts";
import { answerInJson } from "./http.ts";
import { logRequests } from "./log.ts";
import { peopleRoutes } from "./people.ts";
import { PgQuotaStore } from "./quota.ts";
import { rateRoutes } from "./rates.ts";
import { reminderRoutes } from "./reminders.ts";
import { reportRoutes } from "./reports.ts";
import { ruleRoutes } from "./rules.ts";

export function buildServer(options: ServerOptions): FastifyInstance {
  const ctx = createContext(options), quota = new PgQuotaStore(options.extractor);
  // Unknown fields are refused, not dropped: a client that sends one has the wrong idea of what it does.
  // Only an upload may be large, and it says so itself. Nobody may hold a request open for ever.
  const app = Fastify({ bodyLimit: 64 * 1024, requestTimeout: 120_000, trustProxy: options.trustProxy ?? false, ajv: { customOptions: { removeAdditional: false } } });
  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer" }, (_r, b, done) => done(null, b));
  // What these answer belongs to one person, so no browser or proxy keeps a copy that outlives the session.
  app.addHook("onRequest", async (request, reply) => { if (/^\/(admin\/)?v1\//.test(request.url)) reply.header("cache-control", "no-store"); });
  // An answer is data, so a browser may not guess its type, run it or show it in a frame. The pages of the site set their own policy over this.
  const safe = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "content-security-policy": "default-src 'none'; frame-ancestors 'none'", ...(options.secureCookies ? { "strict-transport-security": "max-age=31536000" } : {}) };
  app.addHook("onRequest", async (_request, reply) => { reply.headers(safe); });
  logRequests(app, ctx.log);
  answerInJson(app, ctx.log);
  healthRoutes(app, options);
  const gate = accountRoutes(app, ctx);
  peopleRoutes(app, ctx, gate);
  adminRoutes(app, ctx, gate);
  documentRoutes(app, ctx, quota);
  entryRoutes(app, ctx);
  rateRoutes(app, ctx);
  reportRoutes(app, ctx, quota);
  ruleRoutes(app, ctx);
  helpRoutes(app, ctx);
  reminderRoutes(app, ctx, gate);
  return app;
}
