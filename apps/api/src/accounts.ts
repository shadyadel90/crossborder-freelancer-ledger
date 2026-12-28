import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type pg from "pg";
import { type PoolClient, type Scope, createWorkspace, findLogin, withScope } from "@ledger/db";
import { type CountryCode, PACKS } from "@ledger/domain";
import { REGION_OF } from "@ledger/files";
import { COOKIE, type Context, type Session, fromBrowser } from "./context.ts";
import { COUNTRIES, Refused, body, sha256, text } from "./http.ts";
import { checkPassword, hashPassword, refuseCommon } from "./password.ts";

const DAYS = { browser: 0.5, phone: 30 } as const;
type Device = keyof typeof DAYS;
/** Tries allowed before a wait: one person at one address, one address, one account from anywhere. */
export const FREE_TRIES = { pair: 5, address: 30, account: 50, signUp: 10 } as const;

const tidy = (email: string) => email.trim().normalize("NFC").toLowerCase();
export const emailKey = (email: string) => sha256(`email:${tidy(email)}`);

/** One home or office line has a whole /64 of IPv6 addresses, so its first half counts as the address. An IPv4 address written as IPv6 is the same address. */
export function senderOf(ip: string): string {
  const plain = ip.split("%")[0]!.toLowerCase(), v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(plain)?.[1];
  if (v4 || !plain.includes(":")) return v4 ?? plain;
  const [head, tail] = plain.split("::"), left = head ? head.split(":") : [], right = tail ? tail.split(":") : [];
  const zeros = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  return [...left, ...Array<string>(zeros).fill("0"), ...right].slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** Twenty letters and digits, 100 random bits. The letters that look like digits are left out. */
export const newCode = () => [...randomBytes(20)].map((b) => LETTERS[b & 31]).join("").replace(/.{5}(?=.)/g, "$&-");
export const codeKey = (kind: "recovery" | "invitation", typed: string) => sha256(`${kind}:${typed.toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/[^0-9A-Z]/g, "")}`);

export interface NewAccount { email: string; password: string; name: string; country: CountryCode; role?: "owner" | "viewer"; tenantId?: string }
/** One transaction: the workspace, the person and the way to find them by email, or none of it. `first` runs inside it. */
export async function createAccount(app: pg.Pool, a: NewAccount, first: (db: PoolClient) => Promise<void> = async () => {}) {
  refuseCommon(a.password, a.email);
  const scope: Scope = { tenantId: a.tenantId ?? randomUUID(), regionId: REGION_OF[a.country], countryCode: a.country };
  const recoveryCode = newCode(), hash = await hashPassword(a.password);
  const userId = await withScope(app, scope, { kind: "system" }, async (db) => {
    await first(db);
    if (!a.tenantId) await createWorkspace(db, scope, "Freelancer");
    const user = (await db.query(
      `INSERT INTO users (tenant_id, region_id, country_code, email, display_name, password_hash, role, recovery_sha256)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING user_id`,
      [scope.tenantId, scope.regionId, a.country, tidy(a.email), a.name.trim(), hash, a.role ?? "owner", codeKey("recovery", recoveryCode)])).rows[0].user_id as string;
    const made = await db.query("INSERT INTO logins VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING", [emailKey(a.email), scope.tenantId, scope.regionId, a.country, user]);
    // There is no message to send, so the page has to say it. The limit per address keeps this from being used to test a list.
    if (!made.rowCount) throw new Refused(409, "EMAIL_TAKEN", "There is already an account with this email");
    return user;
  });
  return { scope, userId, recoveryCode };
}

export function accountRoutes(app: FastifyInstance, ctx: Context) {
  const { options, session, inScope } = ctx;
  const credentials = { email: { ...text(254), pattern: "^\\s*[^\\s@]+@[^\\s@]+\\.[^\\s@]+\\s*$" }, device: { enum: Object.keys(DAYS) } };
  const newPassword = text(200, 10);

  async function limit(subject: string, freeTries: number): Promise<void> {
    const wait = (await options.app.query("SELECT app.count_sign_in($1, $2) AS seconds", [sha256(subject), freeTries])).rows[0].seconds as number;
    if (wait > 0) throw new Refused(429, "WAIT", `Too many tries. Wait ${wait} seconds`, { "retry-after": String(wait) });
  }
  const forget = (...subjects: string[]) => options.app.query("DELETE FROM sign_in_attempts WHERE subject_sha256 = ANY($1)", [subjects.map(sha256)]);
  const limitSignUp = (request: FastifyRequest) => limit(`sign-up:${senderOf(request.ip)}`, FREE_TRIES.signUp);
  /** `door` keeps the counts of the team apart from those of the people they serve. The answer is called once the password was right. */
  async function limitSignIn(email: string, request: FastifyRequest, door: "" | "staff:" = "") {
    const from = senderOf(request.ip);
    const s = { pair: `${door}pair:${tidy(email)}:${from}`, address: `${door}address:${from}`, account: `${door}account:${tidy(email)}` };
    await limit(s.address, FREE_TRIES.address);
    await limit(s.pair, FREE_TRIES.pair);
    await limit(s.account, FREE_TRIES.account);
    return async () => { await forget(s.pair, s.account); await options.app.query("SELECT app.take_back_try($1, $2)", [sha256(s.address), FREE_TRIES.address]); };
  }

  /**
   * `first` runs in the same transaction, after the person's row is held. A new password waits for that row,
   * so it ends every session begun before it, also one that begins at the same moment.
   */
  async function startSession(request: FastifyRequest, reply: FastifyReply, scope: Scope, userId: string, device: Device = "browser", first: (db: PoolClient, passwordHash: string | null) => Promise<void> = async () => {}) {
    const secret = randomBytes(32).toString("base64url");
    const { expires_at: expiresAt } = await withScope(options.app, scope, { kind: "system" }, async (db) => {
      const person = (await db.query("SELECT password_hash FROM users WHERE user_id = $1 FOR NO KEY UPDATE", [userId])).rows[0];
      await first(db, person?.password_hash ?? null);
      return (await db.query("INSERT INTO sessions VALUES ($1,$2,$3,$4,$5, now() + $6 * interval '1 day') RETURNING expires_at", [scope.tenantId, scope.regionId, scope.countryCode, sha256(secret), userId, DAYS[device]])).rows[0];
    });
    const token = `${scope.countryCode}.${scope.tenantId}.${secret}`;
    if (!fromBrowser(request)) return { token, expiresAt };
    setCookie(reply, token, DAYS[device] * 86_400);
    return { expiresAt };
  }
  const wrongPassword = () => new Refused(401, "WRONG_SIGN_IN", "The password is wrong");
  /** Asks for the password again before something that a borrowed, open browser must not do. Gives back the hash it matched, which may be replaced meanwhile. */
  async function samePerson(s: Session, request: FastifyRequest, password: string): Promise<{ email: string; password_hash: string }> {
    const { rows: [u] } = await inScope(s, (db) => db.query("SELECT email, password_hash FROM users WHERE user_id = $1", [s.userId]));
    const done = await limitSignIn(u.email, request);
    if (!(await checkPassword(u.password_hash, password))) throw wrongPassword();
    await done();
    return u;
  }
  const setCookie = (reply: FastifyReply, value: string, seconds: number) =>
    reply.header("set-cookie", `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${seconds}${options.secureCookies ? "; Secure" : ""}`);

  app.post<{ Body: { email: string; password: string; name: string; country: CountryCode; device?: Device } }>("/v1/accounts", {
    schema: body({ ...credentials, password: newPassword, name: text(80), country: { enum: COUNTRIES } }, ["email", "password", "name", "country"]),
  }, async (request, reply) => {
    await limitSignUp(request);
    const { scope, userId, recoveryCode } = await createAccount(options.app, request.body);
    return reply.status(201).send({ ...(await startSession(request, reply, scope, userId, request.body.device)), recoveryCode });
  });

  app.post<{ Body: { email: string; password: string; device?: Device } }>("/v1/sessions", {
    schema: body({ ...credentials, password: text(200) }, ["email", "password"]),
  }, async (request, reply) => {
    const { email, password, device } = request.body;
    const done = await limitSignIn(email, request);
    const login = await findLogin(options.app, emailKey(email));
    const stored = login && await withScope(options.app, login.scope, { kind: "system" }, async (db) =>
      (await db.query("SELECT password_hash FROM users WHERE user_id = $1", [login.userId])).rows[0]?.password_hash as string | null);
    const wrong = () => new Refused(401, "WRONG_SIGN_IN", "Email or password is wrong");
    if (!(await checkPassword(stored ?? null, password)) || !login) throw wrong();
    await done();
    return reply.status(201).send(await startSession(request, reply, login.scope, login.userId, device, async (_, now) => { if (now !== stored) throw wrong(); }));
  });

  /** Swaps a token that still works for a new one, so a phone in use stays signed in and a copied token dies. */
  app.post("/v1/sessions/renew", async (request, reply) => {
    const s = await session(request);
    return reply.status(201).send(await startSession(request, reply, s.scope, s.userId, fromBrowser(request) ? "browser" : "phone", async (db) => {
      if (!(await db.query("DELETE FROM sessions WHERE token_sha256 = $1", [s.tokenSha256])).rowCount) throw new Refused(401, "SIGN_IN", "This session was already renewed");
    }));
  });

  app.delete("/v1/sessions", async (request, reply) => {
    const s = await session(request);
    await inScope(s, (db) => db.query("DELETE FROM sessions WHERE token_sha256 = $1", [s.tokenSha256]));
    if (fromBrowser(request)) setCookie(reply, "", 0);
    return reply.status(204).send();
  });

  /** The code shown at sign-up is the only way back in. It works once and gives a new one. */
  app.post<{ Body: { email: string; code: string; password: string; device?: Device } }>("/v1/recovery", {
    schema: body({ ...credentials, code: text(40), password: newPassword }, ["email", "code", "password"]),
  }, async (request, reply) => {
    const { email, code, password, device } = request.body;
    refuseCommon(password, email);
    const done = await limitSignIn(email, request);
    const login = await findLogin(options.app, emailKey(email));
    const recoveryCode = newCode(), hash = await hashPassword(password);
    const wrong = () => new Refused(401, "WRONG_CODE", "Email or recovery code is wrong");
    if (!login) throw wrong();
    // The code is used up only if the session begins. Someone whose account is on hold still has theirs afterwards.
    const session = await startSession(request, reply, login.scope, login.userId, device, async (db) => {
      const r = await db.query("UPDATE users SET password_hash = $1, recovery_sha256 = $2 WHERE user_id = $3 AND recovery_sha256 = $4 AND anonymized_at IS NULL", [hash, codeKey("recovery", recoveryCode), login.userId, codeKey("recovery", code)]);
      if (!r.rowCount) throw wrong();
      await db.query("DELETE FROM sessions WHERE user_id = $1", [login.userId]);
    });
    await done();
    return reply.status(201).send({ ...session, recoveryCode });
  });

  /** For someone who is signed in and no longer has their code. The one before stops working. */
  app.post<{ Body: { password: string } }>("/v1/me/recovery-code", { schema: body({ password: text(200) }, ["password"]) }, async (request, reply) => {
    const s = await session(request), recoveryCode = newCode();
    const { password_hash: checked } = await samePerson(s, request, request.body.password);
    const { rowCount } = await inScope(s, (db) => db.query("UPDATE users SET recovery_sha256 = $1 WHERE user_id = $2 AND password_hash = $3", [codeKey("recovery", recoveryCode), s.userId, checked]));
    if (!rowCount) throw wrongPassword();
    return reply.status(201).send({ recoveryCode });
  });

  app.get("/v1/me", async (request) => {
    const s = await session(request);
    const u = await inScope(s, async (db) => (await db.query("SELECT email, display_name FROM users WHERE user_id = $1", [s.userId])).rows[0]);
    return { userId: s.userId, email: u.email, name: u.display_name, role: s.role, country: s.country, region: s.scope.regionId, homeCurrency: PACKS[s.country].homeCurrency };
  });

  /** Gives a new recovery code too, so a code that someone else made with the old password opens nothing. */
  app.post<{ Body: { current: string; password: string } }>("/v1/me/password", {
    schema: body({ current: text(200), password: newPassword }, ["current", "password"]),
  }, async (request, reply) => {
    const s = await session(request), recoveryCode = newCode();
    const { email, password_hash: checked } = await samePerson(s, request, request.body.current);
    refuseCommon(request.body.password, email);
    const hash = await hashPassword(request.body.password);
    await inScope(s, async (db) => {
      const { rowCount } = await db.query("UPDATE users SET password_hash = $1, recovery_sha256 = $2 WHERE user_id = $3 AND password_hash = $4", [hash, codeKey("recovery", recoveryCode), s.userId, checked]);
      if (!rowCount) throw wrongPassword();
      await db.query("DELETE FROM sessions WHERE user_id = $1 AND token_sha256 <> $2", [s.userId, s.tokenSha256]);
    });
    return reply.status(201).send({ recoveryCode });
  });

  /**
   * Closing clears the person and keeps the ledger. The password is asked again because it cannot be undone.
   * When the owner leaves, everyone they let in leaves too, because nobody would be left who could end it.
   */
  app.post<{ Body: { password: string } }>("/v1/me/close", { schema: body({ password: text(200) }, ["password"]) }, async (request, reply) => {
    const s = await session(request);
    await samePerson(s, request, request.body.password);
    await inScope(s, async (db) => {
      await db.query("SELECT app.anonymize_user($1)", [s.userId]);
      if (s.role !== "owner") return;
      await db.query("DELETE FROM invitations");
      for (const { user_id } of (await db.query("SELECT user_id FROM users WHERE role = 'viewer' AND anonymized_at IS NULL")).rows) await db.query("SELECT app.anonymize_user($1)", [user_id]);
    });
    if (fromBrowser(request)) setCookie(reply, "", 0);
    return reply.status(204).send();
  });
  return { credentials, newPassword, limitSignIn, limitSignUp, startSession };
}
/** What another way in, an invitation, needs from this one. */
export type AccountGate = ReturnType<typeof accountRoutes>;
