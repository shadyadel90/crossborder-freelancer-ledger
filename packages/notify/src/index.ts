import { CircuitBreaker } from "@ledger/ai";

/** Reminder delivery. The channels here are test doubles: nothing is connected to a real service. */
export interface Reminder {
  readonly tenantId: string;
  readonly deviceToken: string;
  /** Newer messages with the same key replace older ones on the device. */
  readonly collapseKey: string;
  readonly title: string;
  readonly body: string;
  readonly sendAt: string;
}
export type SendResult = "sent" | "unregistered";
export interface Channel {
  readonly name: string;
  readonly microUsdPerMessage: bigint;
  send(reminder: Reminder): Promise<SendResult>;
}
export type Outcome =
  | { readonly status: "sent"; readonly channel: string }
  | { readonly status: "suppressed" | "over-budget" | "failed" | "superseded" };

/** Tries channels in order, forgets dead device tokens, and stops at the daily spending cap. */
export class ReminderSender {
  readonly #channels: readonly Channel[];
  readonly #breakers: Map<string, CircuitBreaker>;
  readonly #dead = new Set<string>();
  readonly #cap: bigint;
  #spent = 0n;

  constructor(channels: readonly Channel[], capMicroUsd: bigint, now?: () => number) {
    this.#channels = channels;
    this.#cap = capMicroUsd;
    this.#breakers = new Map(channels.map((c) => [c.name, new CircuitBreaker(3, 60_000, now)]));
  }
  get spentMicroUsd(): bigint { return this.#spent; }

  async send(reminder: Reminder): Promise<Outcome> {
    if (this.#dead.has(reminder.deviceToken)) return { status: "suppressed" };
    let overBudget = false;
    for (const channel of this.#channels) {
      const breaker = this.#breakers.get(channel.name)!;
      if (this.#spent + channel.microUsdPerMessage > this.#cap) { overBudget = true; continue; }
      if (!breaker.allow()) continue;
      // Counted before the call: parallel sends must not pass the cap together.
      this.#spent += channel.microUsdPerMessage;
      try {
        const result = await channel.send(reminder);
        breaker.success();
        if (result === "unregistered") {
          this.#dead.add(reminder.deviceToken);
          return { status: "suppressed" };
        }
        return { status: "sent", channel: channel.name };
      } catch {
        this.#spent -= channel.microUsdPerMessage;
        breaker.failure();
      }
    }
    return { status: overBudget ? "over-budget" : "failed" };
  }

  /** Of several reminders with one collapse key, only the latest goes out. */
  async sendBatch(reminders: readonly Reminder[]): Promise<Outcome[]> {
    const latest = new Map<string, Reminder>();
    const key = (r: Reminder) => JSON.stringify([r.tenantId, r.deviceToken, r.collapseKey]);
    for (const r of reminders) {
      const seen = latest.get(key(r));
      if (!seen || seen.sendAt <= r.sendAt) latest.set(key(r), r);
    }
    return Promise.all(reminders.map((r) => (latest.get(key(r)) === r ? this.send(r) : { status: "superseded" as const })));
  }
}

/**
 * Limits on text-message codes, to stop someone running up the bill by requesting codes to
 * numbers they profit from. Four counters over an hour; any one of them can say no.
 */
export interface OtpRequest { readonly phoneE164: string; readonly ip: string }
export class OtpShield {
  readonly #hits = new Map<string, number[]>();
  readonly #limits: { phone: number; ip: number; prefix: number; all: number };
  readonly #allowed: readonly string[];
  readonly #now: () => number;
  constructor(allowedPrefixes: readonly string[], limits = { phone: 3, ip: 10, prefix: 50, all: 500 }, now: () => number = Date.now) {
    this.#allowed = allowedPrefixes; this.#limits = limits; this.#now = now;
  }
  allow(request: OtpRequest): { ok: true } | { ok: false; reason: "bad-number" | "country" | "phone" | "ip" | "prefix" | "all" } {
    if (!/^\+[1-9]\d{6,14}$/.test(request.phoneE164)) return { ok: false, reason: "bad-number" };
    if (!this.#allowed.some((p) => request.phoneE164.startsWith(p))) return { ok: false, reason: "country" };
    const since = this.#now() - 3_600_000;
    const keys = { phone: request.phoneE164, ip: request.ip, prefix: request.phoneE164.slice(0, 7), all: "*" } as const;
    const recent = (tier: keyof typeof keys) => (this.#hits.get(`${tier}:${keys[tier]}`) ?? []).filter((t) => t > since);
    for (const tier of ["phone", "ip", "prefix", "all"] as const) if (recent(tier).length >= this.#limits[tier]) return { ok: false, reason: tier };
    for (const tier of ["phone", "ip", "prefix", "all"] as const) this.#hits.set(`${tier}:${keys[tier]}`, [...recent(tier), this.#now()]);
    return { ok: true };
  }
}
