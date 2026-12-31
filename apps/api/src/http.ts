import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { LedgerRefusal, MoneyError } from "@ledger/domain";
import { COUNTRY_CODES } from "@ledger/domain/countries";
import { Unreadable } from "@ledger/files";
import { Busy } from "@ledger/files/bulkhead";
import { type Log, mark, note } from "./log.ts";

/** A refusal with a code the clients translate. The message is for whoever reads the response by hand. */
export class Refused extends Error {
  readonly status: number;
  readonly code: string;
  readonly headers: Record<string, string>;
  /** What a client needs to go on from here, sent beside the error. */
  readonly more: object;
  constructor(status: number, code: string, message: string, headers: Record<string, string> = {}, more: object = {}) { super(message); this.status = status; this.code = code; this.headers = headers; this.more = more; }
}
export const missing = (what: string) => new Refused(404, "NOT_FOUND", `No such ${what}`);
export const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest();

/** One home or office line has a whole /64 of IPv6 addresses, so its first half counts as the address. An IPv4 address written as IPv6 is the same address. */
export function senderOf(ip: string): string {
  const plain = ip.split("%")[0]!.toLowerCase(), v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(plain)?.[1];
  if (v4 || !plain.includes(":")) return v4 ?? plain;
  const [head, tail] = plain.split("::"), left = head ? head.split(":") : [], right = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  return [...left, ...Array<string>(zeros).fill("0"), ...right].slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

export const UUID = "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";
export const COUNTRIES = COUNTRY_CODES;
export const text = (maxLength: number, minLength = 1) => ({ type: "string", minLength, maxLength });
export const id = { type: "string", pattern: UUID };
export const body = (properties: Record<string, object>, required: string[]) => ({ body: { type: "object", additionalProperties: false, properties, required } });
export const params = (...names: string[]) => ({ params: { type: "object", properties: Object.fromEntries(names.map((n) => [n, n === "line" ? { type: "integer", minimum: 0, maximum: 5000 } : id])), required: names } });

export const SAME_PAYMENT_TEXT = "This looks like a payment that is already in the ledger. Open the web app to say whether it is the same one";

/** Rules the database keeps by itself. It names them in the hint. */
const DATABASE_REFUSALS: Record<string, [status: number, message: string]> = {
  OLD_READING: [409, "This page was read again since. Open it again"],
  PAGE_SETTLED: [409, "A line of this page is already in the ledger, so the page is not read again"],
  RATE_REASON: [422, "Another rate was used for this currency and day. Say why this one differs"],
  ALREADY_CORRECTED: [409, "Use the newest version of this entry"],
  SAME_PAYMENT: [409, SAME_PAYMENT_TEXT],
  ALREADY_VOIDED: [409, "This entry was voided, so it is not corrected"],
  SUSPENDED: [403, "This account is on hold"],
  ADMIN_ONLY: [403, "This needs an admin"],
  NOT_YOURSELF: [409, "Another admin has to do this"],
  TOO_MANY_REQUESTS: [429, "Five questions were asked in a day. Try again tomorrow"],
  HELP_STEP: [409, "This request has moved on. Load it again"],
  WRONG_ACCOUNTANT: [422, "This accountant cannot be offered or sign here"],
  ALREADY_LISTED: [409, "This licence is on the list already"],
  FUTURE_DATE: [422, "This date has not come yet"],
  SECOND_PERSON: [403, "An entry is checked by someone who did not lock it"],
};

export function answerInJson(app: FastifyInstance, log: Log): void {
  app.setReplySerializer((payload) => JSON.stringify(payload, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
  app.setErrorHandler((error: Error & { validation?: unknown; code?: string; hint?: string; statusCode?: number }, request, reply) => {
    const send = (status: number, code: string, message: string, more: object = {}) => {
      note(request, { code, ...([401, 403, 429].includes(status) ? { from: mark(senderOf(request.ip)) } : {}) });
      return reply.status(status).send({ error: { code, message }, ...more });
    };
    if (error instanceof Refused) { reply.headers(error.headers); return send(error.status, error.code, error.message, error.more); }
    if (error instanceof LedgerRefusal) return send(error.code === "HUMAN_REQUIRED" ? 403 : 422, error.code, error.message);
    if (error instanceof MoneyError) return send(422, "BAD_AMOUNT", error.message);
    if (error instanceof Busy) return send(503, "BUSY", "Too much is running at once, try again shortly");
    if (error instanceof Unreadable) return send(422, "UNREADABLE", error.message);
    if (error.code === "22003") return send(422, "BAD_AMOUNT", "The amount is larger than the ledger can hold");
    if (error.code === "22021" || error.code === "22P05") return send(400, "BAD_REQUEST", "A character in this text cannot be stored");
    if (error.validation) return send(400, "BAD_REQUEST", error.message);
    const known = error.code === "P0001" && DATABASE_REFUSALS[error.hint ?? ""];
    if (known) return send(known[0], error.hint!, known[1]);
    if (error.code === "23505") return send(409, "ALREADY_DONE", "This was already recorded");
    if (error.statusCode === 413) return send(413, "TOO_LARGE", "The limit is 10 MB for a file and 64 KB for anything else");
    if (error.statusCode && error.statusCode < 500) return send(error.statusCode, "BAD_REQUEST", error.message);
    log("error", "failed", { name: error.name, code: error.code, message: error.message, at: error.stack?.split("\n").slice(1, 4).map((l) => l.trim()) });
    return send(500, "INTERNAL", "Something failed on our side. Nothing was saved");
  });
}
