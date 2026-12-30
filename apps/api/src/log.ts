import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";

export type Level = "info" | "warn" | "error";
export type Log = (level: Level, event: string, fields?: Readonly<Record<string, unknown>>) => void;

const HIDDEN: readonly [RegExp, string][] = [
  [/\/calendar\/(?!:)[^\s"'<>?]+/g, "/calendar/[secret]"],
  [/[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+/g, "[email]"],
  [/\b[A-Z]{2}\.[0-9a-f-]{36}\.[\w-]{20,}/g, "[token]"],
  [/\bsk-[\w-]{8,}|\bBearer\s+\S+/gi, "[key]"],
  [/\b[0-9A-HJKMNP-TV-Z]{5}(?:-[0-9A-HJKMNP-TV-Z]{5}){3}\b/g, "[code]"],
  [/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g, "[account]"],
  [/\+?\d(?:[ .-]?\d){8,}/g, "[number]"],
];
/** What a message may carry by accident. Ids stay, because they are how a line is followed to a row. */
export function scrub(text: string): string {
  // An id is taken out first and put back, or its digits would read as an account number.
  const ids: string[] = [];
  let out = text.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b(?!\.)/gi, (id) => `\u0000${ids.push(id) - 1}\u0000`);
  for (const [what, name] of HIDDEN) out = out.replace(what, name);
  return out.replace(/\u0000(\d+)\u0000/g, (_, i: string) => ids[Number(i)]!);
}

const trace = new AsyncLocalStorage<string>();
/** One JSON object to a line. Every text in it goes through `scrub`, whoever wrote it. */
export function createLog(write: (line: string) => void = (l) => { process.stdout.write(l); }, now: () => Date = () => new Date()): Log {
  return (level, event, fields = {}) => write(`${JSON.stringify({ time: now().toISOString(), level, event, trace_id: trace.getStore(), ...fields }, (key, v) => (typeof v === "bigint" ? v.toString() : typeof v === "string" && key !== "trace_id" && key !== "time" ? scrub(v) : v))}\n`);
}

const MARK_KEY = randomBytes(32);
/** Tells two addresses or emails apart without saying which they are. The key lives as long as the process, so nobody can work a mark back later. Letters only, or `scrub` could take it for a number. */
export const mark = (value: string) => createHmac("sha256", MARK_KEY).update(value).digest("hex").slice(0, 12).replace(/./g, (c) => "abcdefghijklmnop"[parseInt(c, 16)]!);
const notes = new WeakMap<FastifyRequest, Record<string, unknown>>();
/** Something for the line of this request. Only codes, ids and marks. */
export const note = (request: FastifyRequest, fields: Record<string, unknown>) => { notes.set(request, { ...notes.get(request), ...fields }); };

/** The first part of a W3C traceparent header, so one id can follow a request from another service. */
const incoming = (header: unknown) => (typeof header === "string" ? /^00-(?!0{32})([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/.exec(header)?.[1] : undefined);

/** One line for each request: the pattern of its route, never the address, because an address can hold a search or a name. */
export function logRequests(app: FastifyInstance, log: Log): void {
  app.addHook("onRequest", (request, reply, done) => {
    const id = incoming(request.headers.traceparent) ?? randomBytes(16).toString("hex");
    reply.header("x-trace-id", id);
    trace.run(id, done);
  });
  app.addHook("onResponse", (request, reply, done) => {
    const route = request.routeOptions.url ?? "none";
    // The two probes are asked every few seconds. Only a failing one is worth a line.
    if (!(PROBES.has(route) && reply.statusCode < 400)) log(reply.statusCode >= 500 ? "error" : "info", "request", { method: request.method, route, status: reply.statusCode, ms: Math.round(reply.elapsedTime), ...notes.get(request) });
    done();
  });
}
const PROBES = new Set(["/healthz", "/readyz"]);
