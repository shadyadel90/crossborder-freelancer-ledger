import type { FastifyRequest } from "fastify";
import type pg from "pg";
import type { Provider, QuotaLimits } from "@ledger/ai";
import { type DbActor, type PoolClient, type Scope, withScope } from "@ledger/db";
import type { CountryCode } from "@ledger/domain";
import { REGION_OF } from "@ledger/files";
import type { Log } from "./log.ts";
import { Refused, UUID, sha256 } from "./http.ts";

export interface ServerOptions {
  readonly app: pg.Pool;
  readonly extractor: pg.Pool;
  /** The role for the people who run the service. Without it the admin panel does not exist. */
  readonly admin?: pg.Pool;
  readonly providers: readonly Provider[];
  readonly storageDir: string;
  readonly limits?: QuotaLimits;
  readonly now?: () => Date;
  /** Set when the site is served over https. Safari drops such a cookie on plain http, so it is off on a local machine. */
  readonly secureCookies?: boolean;
  /** Set when a proxy of ours stands in front. The address of a caller then comes from the header it adds. */
  readonly trustProxy?: boolean;
  readonly log?: Log;
}

export interface Session { scope: Scope; country: CountryCode; userId: string; role: "owner" | "viewer"; actor: DbActor; tokenSha256: Buffer }

export const COOKIE = "ledger_session";
/** Sent by our own web page. Another site cannot add it to a request without permission this server never gives. */
export const CLIENT_HEADER = "x-ledger-client";
export const fromBrowser = (request: FastifyRequest) => request.headers[CLIENT_HEADER] === "web";

export function createContext(options: ServerOptions) {
  const denied = () => new Refused(401, "SIGN_IN", "Sign in first");

  /** The phone sends its token in a header. The browser has it in a cookie that its scripts cannot read. */
  function tokenOf(request: FastifyRequest): string | undefined {
    const header = request.headers.authorization;
    if (header) return /^Bearer (\S+)$/.exec(header)?.[1];
    const cookie = request.headers.cookie?.split("; ").find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    if (cookie && !["GET", "HEAD"].includes(request.method) && !fromBrowser(request)) throw new Refused(403, "CROSS_SITE", "This request did not come from the app");
    return cookie;
  }

  /**
   * The token carries its scope so the row can be looked up under row security. The scope is only
   * a claim: a forged one points at rows that do not hold this token, and finds nothing.
   */
  async function session(request: FastifyRequest): Promise<Session> {
    const match = /^(EG|GB|US)\.([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/.exec(tokenOf(request) ?? "");
    if (!match || !new RegExp(UUID).test(match[2]!)) throw denied();
    const country = match[1] as CountryCode;
    const scope: Scope = { tenantId: match[2]!, regionId: REGION_OF[country], countryCode: country };
    const tokenSha256 = sha256(match[3]!);
    const row = await withScope(options.app, scope, { kind: "system" }, async (db) => (await db.query(
      `SELECT u.user_id, u.role FROM sessions s JOIN users u USING (tenant_id, region_id, country_code, user_id)
       WHERE s.token_sha256 = $1 AND s.expires_at > now() AND u.anonymized_at IS NULL AND u.suspended_at IS NULL`, [tokenSha256])).rows[0]);
    if (!row) throw denied();
    return { scope, country, userId: row.user_id, role: row.role, actor: { kind: "human", userId: row.user_id }, tokenSha256 };
  }

  return {
    options,
    log: options.log ?? (() => {}),
    now: options.now ?? (() => new Date()),
    session,
    async owner(request: FastifyRequest): Promise<Session> {
      const s = await session(request);
      if (s.role !== "owner") throw new Refused(403, "READ_ONLY", "This account can look but not change anything");
      return s;
    },
    keys: (s: Session) => [s.scope.tenantId, s.scope.regionId, s.scope.countryCode],
    inScope: <T>(s: Session, work: (db: PoolClient) => Promise<T>) => withScope(options.app, s.scope, s.actor, work),
    human: (s: Session) => ({ kind: "human", userId: s.userId }) as const,
  };
}
export type Context = ReturnType<typeof createContext>;
