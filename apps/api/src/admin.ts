import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { PoolClient } from "@ledger/db";
import { CLIENT_HEADER, type Context, checkPerson, fromBrowser } from "./context.ts";
import { countryRoutes } from "./admin-countries.ts";
import { type AccountGate, newCode } from "./accounts.ts";
import { COUNTRIES, Refused, body, id, missing, params, sha256, text } from "./http.ts";
import { note } from "./log.ts";
import { checkPassword, hashPassword } from "./password.ts";

const HOURS = 8, PAGE_SIZE = 50;
interface Staff { id: string; email: string; name: string; role: "admin" | "support"; mustChange: boolean; token: Buffer }

/**
 * For the people who run the service. Its own sign-in, its own cookie and its own database role, which
 * has no right to any table with money, pages or history. The rules about who may change what are
 * in the database functions this calls, not here.
 */
export function adminRoutes(app: FastifyInstance, ctx: Context, gate: AccountGate): void {
  const pool = ctx.options.admin;
  if (!pool) return;
  const COOKIE = `${ctx.options.secureCookies ? "__Secure-" : ""}ledger_staff`;

  async function asStaff<T>(staffId: string | null, work: (db: PoolClient) => Promise<T>): Promise<T> {
    const db = await pool!.connect();
    try {
      await db.query("BEGIN");
      await db.query("SELECT set_config('app.staff_id', $1, true)", [staffId ?? ""]);
      const result = await work(db);
      await db.query("COMMIT");
      return result;
    } catch (error) { await db.query("ROLLBACK").catch(() => {}); throw error; } finally { db.release(); }
  }
  /** The same lock as app.staff_change, so a sign-in and a change of password or access never run side by side. */
  const waitForStaff = (db: PoolClient) => db.query("SELECT pg_advisory_xact_lock(4)");
  const noteRead = (db: PoolClient, action: string, detail: Record<string, unknown>) =>
    db.query("SELECT app.staff_note_read($1, $2::jsonb)", [action, JSON.stringify(detail)]);
  const setCookie = (reply: FastifyReply, value: string, seconds: number) =>
    reply.header("set-cookie", `${COOKIE}=${value}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${seconds}${ctx.options.secureCookies ? "; Secure" : ""}`);

  async function staff(request: FastifyRequest, early = false): Promise<Staff> {
    if (!["GET", "HEAD"].includes(request.method) && !fromBrowser(request)) throw new Refused(403, "CROSS_SITE", `Send ${CLIENT_HEADER}`);
    const secret = request.headers.cookie?.split("; ").find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) ?? "", token = sha256(secret);
    const row = secret && (await asStaff(null, (db) => db.query(
      `SELECT s.staff_id AS id, s.email, s.name, s.role, s.must_change AS "mustChange" FROM staff_sessions x JOIN staff s USING (staff_id) WHERE x.token_sha256 = $1 AND x.expires_at > now() AND s.disabled_at IS NULL`, [token]))).rows[0];
    if (!row) throw new Refused(401, "SIGN_IN", "Sign in first");
    checkPerson(request, row.id);
    if (row.mustChange && !early) throw new Refused(403, "NEW_PASSWORD", "Choose your own password first");
    return { ...row, token };
  }

  app.post<{ Body: { email: string; password: string } }>("/admin/v1/sessions", { schema: body({ email: gate.credentials.email, password: text(200) }, ["email", "password"]) }, async (request, reply) => {
    if (!fromBrowser(request)) throw new Refused(403, "CROSS_SITE", `Send ${CLIENT_HEADER}`);
    const { email, password } = request.body, done = await gate.limitSignIn(email, request, "staff:");
    const row = (await asStaff(null, (db) => db.query("SELECT staff_id, password_hash FROM staff WHERE lower(email) = lower($1) AND disabled_at IS NULL", [email.trim()]))).rows[0];
    if (row) note(request, { user: row.staff_id });
    if (!(await checkPassword(row?.password_hash ?? null, password)) || !row) throw new Refused(401, "WRONG_SIGN_IN", "Email or password is wrong");
    await done();
    const secret = randomBytes(32).toString("base64url");
    await asStaff(null, async (db) => {
      await db.query("DELETE FROM staff_sessions WHERE expires_at < now()");
      // Checking the password took a moment. If it was changed since, this sign-in is with the old one.
      await waitForStaff(db);
      const made = await db.query("INSERT INTO staff_sessions SELECT $1, staff_id, now() + $3 * interval '1 hour' FROM staff WHERE staff_id = $2 AND password_hash = $4 AND disabled_at IS NULL", [sha256(secret), row.staff_id, HOURS, row.password_hash]);
      if (!made.rowCount) throw new Refused(401, "WRONG_SIGN_IN", "Email or password is wrong");
    });
    setCookie(reply, secret, HOURS * 3600);
    return reply.status(201).send({ signedIn: true });
  });
  app.delete("/admin/v1/sessions", async (request, reply) => {
    const s = await staff(request, true);
    await asStaff(s.id, (db) => db.query("DELETE FROM staff_sessions WHERE token_sha256 = $1", [s.token]));
    setCookie(reply, "", 0);
    return reply.status(204).send();
  });
  app.get("/admin/v1/me", async (request) => { const { token: _, ...me } = await staff(request, true); return me; });
  app.post<{ Body: { current: string; password: string } }>("/admin/v1/me/password", { schema: body({ current: text(200), password: gate.newPassword }, ["current", "password"]) }, async (request, reply) => {
    const s = await staff(request, true), done = await gate.limitSignIn(s.email, request, "staff:");
    note(request, { user: s.id });
    const { password_hash } = (await asStaff(s.id, (db) => db.query("SELECT password_hash FROM staff WHERE staff_id = $1", [s.id]))).rows[0];
    if (!(await checkPassword(password_hash, request.body.current))) throw new Refused(401, "WRONG_SIGN_IN", "The current password is wrong");
    if (request.body.current === request.body.password) throw new Refused(422, "SAME_PASSWORD", "Choose another password than the one you were given");
    await done();
    const hash = await hashPassword(request.body.password);
    await asStaff(s.id, async (db) => {
      await waitForStaff(db);
      await db.query("SELECT app.staff_password($1)", [hash]);
      await db.query("DELETE FROM staff_sessions WHERE staff_id = $1 AND token_sha256 <> $2", [s.id, s.token]);
    });
    return reply.status(204).send();
  });

  /** Counts only. The role that asks could not read an amount if this line tried to. */
  app.get("/admin/v1/numbers", async (request) => {
    const s = await staff(request);
    return asStaff(s.id, async (db) => {
      const body = {
        countries: (await db.query(
          `SELECT c.country_code AS country, count(u.user_id) FILTER (WHERE u.role = 'owner' AND u.anonymized_at IS NULL)::int AS owners, count(u.user_id) FILTER (WHERE u.role = 'viewer' AND u.anonymized_at IS NULL)::int AS viewers,
             count(u.user_id) FILTER (WHERE u.suspended_at IS NOT NULL AND u.anonymized_at IS NULL)::int AS suspended, count(u.user_id) FILTER (WHERE u.anonymized_at IS NOT NULL)::int AS closed
           FROM countries c LEFT JOIN users u USING (country_code) GROUP BY 1 HAVING count(u.user_id) > 0 ORDER BY 1`)).rows,
        days: (await db.query(
          `SELECT d::date::text AS day, coalesce(sum(a.calls), 0)::int AS calls, coalesce(sum(a.micro_usd), 0)::text AS "microUsd", coalesce(sum(a.simulated_micro_usd), 0)::text AS "simulatedMicroUsd"
           FROM generate_series($1::date - 13, $1::date, interval '1 day') d LEFT JOIN ai_usage a ON a.day = d::date GROUP BY 1 ORDER BY 1`, [ctx.now().toISOString().slice(0, 10)])).rows,
        mail: { mode: ctx.options.mail ?? "staged", ...(await db.query("SELECT * FROM app.outbox_counts()")).rows[0] },
      };
      await noteRead(db, "numbers.read", { countries: body.countries.length, days: body.days.length });
      return body;
    });
  });

  app.get<{ Querystring: { search?: string; country?: string; before?: string } }>("/admin/v1/people", { schema: { querystring: { type: "object", additionalProperties: false, properties: { search: text(80, 0), country: { enum: COUNTRIES }, before: id } } } }, async (request) => {
    const s = await staff(request), { search = "", country = null, before = null } = request.query;
    const rows = await asStaff(s.id, async (db) => {
      const found = (await db.query(
        `SELECT user_id AS "userId", display_name AS name, email, role, country_code AS country, region_id AS region, joined_at AS "joinedAt", suspended_at AS "suspendedAt" FROM users
         WHERE anonymized_at IS NULL AND ($1 = '' OR email ILIKE $2 OR display_name ILIKE $2) AND ($4::char(2) IS NULL OR country_code = $4::char(2)) AND ($3::uuid IS NULL OR (joined_at, user_id) < (SELECT p.joined_at, p.user_id FROM users p WHERE p.user_id = $3))
         ORDER BY joined_at DESC, user_id DESC LIMIT ${PAGE_SIZE + 1}`, [search.trim(), `%${search.trim().replace(/[\\%_]/g, "\\$&")}%`, before, country])).rows;
      await noteRead(db, "people.listed", { count: Math.min(found.length, PAGE_SIZE), searched: search.trim() !== "", ...(country ? { country } : {}) });
      return found;
    });
    return { people: rows.slice(0, PAGE_SIZE), next: rows.length > PAGE_SIZE ? rows[PAGE_SIZE - 1].userId as string : null };
  });
  for (const [path, suspend] of [["suspend", true], ["restore", false]] as const) {
    app.post<{ Params: { id: string } }>(`/admin/v1/people/:id/${path}`, { schema: params("id") }, async (request, reply) => {
      const s = await staff(request);
      if (!(await asStaff(s.id, async (db) => (await db.query("SELECT app.staff_suspend($1, $2) AS done", [request.params.id, suspend])).rows[0].done))) throw missing("person to change");
      return reply.status(204).send();
    });
  }

  app.get("/admin/v1/staff", async (request) => {
    const s = await staff(request);
    return { staff: await asStaff(s.id, async (db) => {
      const rows = (await db.query('SELECT staff_id AS "staffId", name, email, role, added_at AS "addedAt", disabled_at AS "disabledAt", must_change AS "mustChange" FROM staff ORDER BY added_at, staff_id')).rows;
      await noteRead(db, "staff.listed", { count: rows.length });
      return rows;
    }) };
  });
  /** The first password is made here and shown once. It opens nothing but the page to replace it. */
  app.post<{ Body: { email: string; name: string; role: "admin" | "support" } }>("/admin/v1/staff", { schema: body({ email: gate.credentials.email, name: text(80), role: { enum: ["admin", "support"] } }, ["email", "name", "role"]) }, async (request, reply) => {
    const s = await staff(request), { email, name, role } = request.body, password = newCode(), hash = await hashPassword(password);
    const staffId = await asStaff(s.id, async (db) => (await db.query("SELECT app.staff_add($1, $2, $3, $4) AS id", [email.trim(), name.trim(), role, hash])).rows[0].id)
      .catch((e: { code?: string }) => { throw e.code === "23505" ? new Refused(409, "EMAIL_TAKEN", "This person is on the team already") : e; });
    return reply.status(201).send({ staffId, password });
  });
  app.post<{ Params: { id: string }; Body: { role?: "admin" | "support"; disabled?: boolean } }>("/admin/v1/staff/:id", { schema: { ...params("id"), ...body({ role: { enum: ["admin", "support"] }, disabled: { type: "boolean" } }, []) } }, async (request, reply) => {
    const s = await staff(request);
    if (!(await asStaff(s.id, async (db) => (await db.query("SELECT app.staff_change($1, $2, $3) AS done", [request.params.id, request.body.role ?? null, request.body.disabled ?? null])).rows[0].done))) throw missing("person");
    return reply.status(204).send();
  });

  app.get<{ Querystring: { before?: number } }>("/admin/v1/log", { schema: { querystring: { type: "object", additionalProperties: false, properties: { before: { type: "integer", minimum: 1 } } } } }, async (request) => {
    const s = await staff(request);
    return asStaff(s.id, async (db) => {
      const rows = (await db.query(
        `SELECT l.seq::int AS seq, l.at, l.action, m.name AS by, l.detail, coalesce(t.name, u.display_name) AS subject FROM staff_log l LEFT JOIN staff m ON m.staff_id = l.staff_id LEFT JOIN staff t ON t.staff_id = l.subject_id LEFT JOIN users u ON u.user_id = l.subject_id
         WHERE l.seq < $1 ORDER BY l.seq DESC LIMIT ${PAGE_SIZE + 1}`, [request.query.before ?? 2 ** 31 - 1])).rows;
      const check = (await db.query("SELECT events::int AS events, broken_at::int AS \"brokenAt\" FROM app.verify_staff_log()")).rows[0];
      await noteRead(db, "staff.log.read", { count: Math.min(rows.length, PAGE_SIZE) });
      return { events: rows.slice(0, PAGE_SIZE), next: rows.length > PAGE_SIZE ? rows[PAGE_SIZE - 1].seq as number : null, check };
    });
  });
  countryRoutes(app, staff, asStaff);
}
