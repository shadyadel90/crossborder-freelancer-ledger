/** What docker-compose.yml falls back to. Everyone can read it, so it is only for one machine that nobody else can reach. */
export const PRINTED = "only-on-this-machine";

/** The setting that still holds the printed secret on a server that strangers can reach, or null. */
export function printedSecret(env: NodeJS.ProcessEnv): string | null {
  if (env.LEDGER_HTTPS !== "1" && !env.LEDGER_PROXY) return null;
  return env.LEDGER_DB_SECRET === PRINTED ? "LEDGER_DB_SECRET" : env.LEDGER_OWNER_URL?.includes(`:${PRINTED}@`) ? "LEDGER_OWNER_PASSWORD" : null;
}
