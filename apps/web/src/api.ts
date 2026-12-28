/** Talks to the server. The session is in a cookie this code cannot see. */
export class ApiError extends Error {
  readonly code: string;
  readonly wait: number;
  readonly body: any;
  constructor(code: string, wait = 0, body: unknown = null) { super(code); this.code = code; this.wait = wait; this.body = body; }
}

let person: string | null = null;
/** Sent with every request from now on, so an answer never comes from, or lands in, someone else's account. */
export const speakFor = (id: string | null) => { person = id; };

export async function api<T = any>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: object | Blob, headers: Record<string, string> = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method, credentials: "same-origin", cache: "no-store",
      headers: { "x-ledger-client": "web", ...(person ? { "x-ledger-person": person } : {}), ...(body instanceof Blob ? { "content-type": "application/octet-stream" } : body ? { "content-type": "application/json" } : {}), ...headers },
      ...(body ? { body: body instanceof Blob ? body : JSON.stringify(body) } : {}),
    });
  } catch { throw new ApiError("OFFLINE"); }
  if (response.status === 204) return undefined as T;
  const answer = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(answer?.error?.code ?? "INTERNAL", Number(response.headers.get("retry-after") ?? 0), answer);
  return answer as T;
}
