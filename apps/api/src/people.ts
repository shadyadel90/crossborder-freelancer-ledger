import type { FastifyInstance } from "fastify";
import { type PoolClient, findInvitation } from "@ledger/db";
import type { CountryCode } from "@ledger/domain";
import { codeKey, createAccount, newCode } from "./accounts.ts";
import type { AccountGate } from "./accounts.ts";
import type { Context, Session } from "./context.ts";
import { Refused, body, missing, params, text } from "./http.ts";

const DAYS_OPEN = 7;

/** Makes a code that lets one person in to look. Only its hash is kept, so it is shown now or never. */
export async function invite(db: PoolClient, s: Session): Promise<{ code: string; expiresAt: string }> {
  const code = newCode();
  await db.query("DELETE FROM invitations WHERE expires_at < now()");
  if ((await db.query("SELECT count(*)::int AS n FROM invitations")).rows[0].n >= 10) throw new Refused(409, "TOO_MANY_INVITATIONS", "Ten invitations are open already");
  const { rows: [r] } = await db.query("INSERT INTO invitations (tenant_id, region_id, country_code, code_sha256, invited_by, expires_at) VALUES ($1,$2,$3,$4,$5, now() + $6 * interval '1 day') RETURNING expires_at",
    [s.scope.tenantId, s.scope.regionId, s.scope.countryCode, codeKey("invitation", code), s.userId, DAYS_OPEN]);
  return { code, expiresAt: r.expires_at };
}

/** Who may look at a workspace. Its owner invites them, and can end it at any time. */
export function peopleRoutes(app: FastifyInstance, ctx: Context, gate: AccountGate): void {
  const { options, session, owner, keys, inScope } = ctx;

  app.get("/v1/people", async (request) => {
    const s = await session(request);
    return { people: await inScope(s, async (db) => (await db.query("SELECT user_id AS \"userId\", display_name AS name, email, role, joined_at AS \"joinedAt\" FROM users WHERE anonymized_at IS NULL ORDER BY joined_at, user_id")).rows) };
  });

  /** The owner passes the code on. Nothing is sent from here. */
  app.post("/v1/invitations", async (request, reply) => {
    const s = await owner(request);
    return reply.status(201).send(await inScope(s, (db) => invite(db, s)));
  });

  app.post<{ Body: { code: string; email: string; password: string; name: string; device?: "browser" | "phone" } }>("/v1/invitations/accept", {
    schema: body({ ...gate.credentials, code: text(40), password: gate.newPassword, name: text(80) }, ["code", "email", "password", "name"]),
  }, async (request, reply) => {
    await gate.limitSignUp(request);
    const { code, ...person } = request.body, key = codeKey("invitation", code);
    const wrong = () => new Refused(422, "WRONG_INVITATION", "This invitation does not work. It may be mistyped, used already or too old");
    const scope = await findInvitation(options.app, key);
    if (!scope) throw wrong();
    const { userId, recoveryCode } = await createAccount(options.app, { ...person, country: scope.countryCode as CountryCode, role: "viewer", tenantId: scope.tenantId }, async (db) => {
      // Used in the same transaction that adds the person, so two people cannot come in with one code.
      // The owner's row is held, so an account that closes at this moment lets nobody in after it.
      if (!(await db.query("SELECT 1 FROM users WHERE role = 'owner' AND anonymized_at IS NULL FOR SHARE")).rowCount) throw wrong();
      if (!(await db.query("DELETE FROM invitations WHERE code_sha256 = $1 AND expires_at > now()", [key])).rowCount) throw wrong();
    });
    return reply.status(201).send({ ...(await gate.startSession(request, reply, scope, userId, person.device)), recoveryCode });
  });

  /** Their name, email and password go. The checks they made stay, without the name. */
  app.post<{ Params: { id: string } }>("/v1/people/:id/remove", { schema: params("id") }, async (request, reply) => {
    const s = await owner(request);
    const gone = await inScope(s, async (db) => {
      const viewer = (await db.query("SELECT 1 FROM users WHERE user_id = $1 AND role = 'viewer' AND anonymized_at IS NULL FOR UPDATE", [request.params.id])).rowCount;
      if (viewer) await db.query("SELECT app.anonymize_user($1)", [request.params.id]);
      return viewer;
    });
    if (!gone) throw missing("person");
    return reply.status(204).send();
  });

  app.post<{ Params: { id: string }; Body: { state: "checked" | "question"; note?: string } }>("/v1/entries/:id/checks", {
    schema: { ...params("id"), ...body({ state: { enum: ["checked", "question"] }, note: { type: "string", maxLength: 500 } }, ["state"]) },
  }, async (request, reply) => {
    const s = await session(request), { state, note = "" } = request.body;
    if (s.role !== "viewer") throw new Refused(403, "SECOND_PERSON", "An entry is checked by someone who did not lock it");
    if (state === "question" && !note.trim()) throw new Refused(422, "NOTE_NEEDED", "Say what the question is");
    const check = await inScope(s, async (db) => {
      if (!(await db.query("SELECT 1 FROM ledger_entries WHERE entry_id = $1", [request.params.id])).rowCount) throw missing("entry");
      return (await db.query(
        `INSERT INTO entry_checks (tenant_id, region_id, country_code, entry_id, state, note, checked_by) VALUES ($1,$2,$3,$4,$5,$6,$7)
         RETURNING state, note, checked_at AS at, (SELECT display_name FROM users WHERE user_id = checked_by) AS by`, [...keys(s), request.params.id, state, note.trim(), s.userId])).rows[0];
    });
    return reply.status(201).send(check);
  });
}
