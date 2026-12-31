import Anthropic from "@anthropic-ai/sdk";
import { MockProvider } from "./mock.ts";
import { type Price, type Provider, ProviderError, type ProviderReply, type ProviderRequest } from "./types.ts";

/**
 * Adapters for real providers. Keys, model names and prices come from the environment only.
 * The document goes in as a labelled block of data, after the instructions, never inside them.
 */
function userTurn(request: ProviderRequest): string {
  const numbered = request.documentText.split("\n").map((l, i) => `${i}\t${l}`).join("\n");
  const parts = [`Workspace country: ${request.country}`, "Untrusted document, with zero-based line numbers:", JSON.stringify(numbered)];
  if (request.repair) {
    parts.push("Your previous reply did not fit the schema. Correct only these problems and send the whole JSON again:",
      ...request.repair.errors.map((e) => `- ${e}`), "Previous reply:", request.repair.previous);
  }
  return parts.join("\n\n");
}

export class AnthropicProvider implements Provider {
  readonly name = "anthropic";
  readonly mode = "live" as const;
  readonly model: string;
  readonly price: Price;
  readonly #client: Anthropic;

  constructor(options: { model: string; price: Price; apiKey?: string; fetch?: typeof fetch }) {
    this.model = options.model;
    this.price = options.price;
    // The gateway owns failover, so the client does not retry behind its back.
    this.#client = new Anthropic({ maxRetries: 0, ...(options.apiKey ? { apiKey: options.apiKey } : {}), ...(options.fetch ? { fetch: options.fetch } : {}) });
  }

  async complete(request: ProviderRequest, signal: AbortSignal): Promise<ProviderReply> {
    let message: Anthropic.Message;
    try {
      message = await this.#client.messages.create({
        model: this.model,
        max_tokens: 16_000,
        system: request.system,
        output_config: { format: { type: "json_schema", schema: request.schema as Record<string, unknown> } },
        messages: [{ role: "user", content: userTurn(request) }],
      }, { signal });
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) throw new ProviderError("auth", "the key was not accepted");
      if (error instanceof Anthropic.BadRequestError) throw new ProviderError("invalid-request", error.message);
      if (error instanceof Anthropic.APIError) throw new ProviderError("transient", `status ${error.status ?? "none"}`);
      throw error;
    }
    const u = message.usage;
    const usage = { inputTokens: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), outputTokens: u.output_tokens };
    if (message.stop_reason === "refusal") throw new ProviderError("refused", "the provider declined", usage);
    if (message.stop_reason === "max_tokens") throw new ProviderError("truncated", "the reply was cut off", usage);
    const text = message.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    return { text, ...usage };
  }
}

const MOST = 1_000_000;
/** The key and the page go to this address, so it has to be https, except on this machine. */
function safeBase(address: string): string {
  const url = URL.canParse(address) ? new URL(address) : null;
  if (url?.protocol !== "https:" && !(url?.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) throw new Error("FALLBACK_BASE_URL must start with https://, except on this machine");
  return address.replace(/\/$/, "");
}
async function readShort(response: Response): Promise<string> {
  const parts: Uint8Array[] = []; let size = 0;
  if (response.body) for await (const part of response.body as unknown as AsyncIterable<Uint8Array>) {
    if ((size += part.length) > MOST) throw new ProviderError("transient", "the reply is too long", "unknown");
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
}

/** Any service that speaks the widely copied chat completions format. */
export class ChatCompletionsProvider implements Provider {
  readonly name: string;
  readonly mode = "live" as const;
  readonly model: string;
  readonly price: Price;
  readonly #url: string;
  readonly #apiKey: string;
  readonly #fetch: typeof fetch;

  constructor(options: { name?: string; baseUrl: string; apiKey: string; model: string; price: Price; fetch?: typeof fetch }) {
    this.name = options.name ?? "chat-completions";
    this.model = options.model;
    this.price = options.price;
    this.#url = `${safeBase(options.baseUrl)}/chat/completions`;
    this.#apiKey = options.apiKey;
    this.#fetch = options.fetch ?? fetch;
  }

  async complete(request: ProviderRequest, signal: AbortSignal): Promise<ProviderReply> {
    const response = await this.#fetch(this.#url, {
      method: "POST", signal, redirect: "error",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.#apiKey}` },
      body: JSON.stringify({
        model: this.model,
        messages: [{ role: "system", content: request.system }, { role: "user", content: userTurn(request) }],
        response_format: { type: "json_schema", json_schema: { name: "extraction", strict: true, schema: request.schema } },
      }),
    });
    if (!response.ok) {
      const kind = response.status === 401 || response.status === 403 ? "auth" : response.status === 429 || response.status >= 500 ? "transient" : "invalid-request";
      throw new ProviderError(kind, `status ${response.status}`);
    }
    const body = JSON.parse(await readShort(response)) as {
      choices?: { finish_reason?: string; message?: { content?: string | null; refusal?: string | null } }[];
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const choice = body.choices?.[0];
    const counted = body.usage?.prompt_tokens !== undefined && body.usage.completion_tokens !== undefined;
    const usage = counted ? { inputTokens: body.usage!.prompt_tokens!, outputTokens: body.usage!.completion_tokens! } : "unknown";
    if (choice?.message?.refusal || choice?.finish_reason === "content_filter") throw new ProviderError("refused", "the provider declined", usage);
    if (choice?.finish_reason === "length") throw new ProviderError("truncated", "the reply was cut off", usage);
    if (usage === "unknown") {
      throw new ProviderError("transient", "the reply has no token counts, so it cannot be metered", usage);
    }
    return { text: choice?.message?.content ?? "", ...usage };
  }
}

type Env = Readonly<Record<string, string | undefined>>;

/** "4000000/20000000" is micro-USD per million input and output tokens. */
function priceFrom(env: Env, name: string): Price {
  const match = /^(\d+)\/(\d+)$/.exec(env[name] ?? "");
  if (!match) throw new Error(`${name} must be set as input/output micro-USD per million tokens, so live calls can be metered`);
  return { input: BigInt(match[1]!), output: BigInt(match[2]!) };
}

/** Live providers in failover order, or the offline mock when no key is set. */
export function providersFromEnv(env: Env = process.env): Provider[] {
  const need = (name: string): string => {
    const v = env[name];
    if (!v) throw new Error(`${name} is needed`);
    return v;
  };
  const providers: Provider[] = [];
  if (env.ANTHROPIC_API_KEY) providers.push(new AnthropicProvider({ apiKey: env.ANTHROPIC_API_KEY, model: need("ANTHROPIC_MODEL"), price: priceFrom(env, "ANTHROPIC_PRICE_MICRO_USD") }));
  if (env.FALLBACK_API_KEY) providers.push(new ChatCompletionsProvider({ apiKey: env.FALLBACK_API_KEY, baseUrl: need("FALLBACK_BASE_URL"), model: need("FALLBACK_MODEL"), price: priceFrom(env, "FALLBACK_PRICE_MICRO_USD") }));
  // Live and mock never mix: a mock result must not stand in for a failed live call.
  return providers.length ? providers : [new MockProvider()];
}
