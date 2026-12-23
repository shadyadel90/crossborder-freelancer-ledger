import assert from "node:assert/strict";
import { test } from "node:test";
import { type Channel, OtpShield, type Reminder, ReminderSender } from "../src/index.ts";

const r = (more: Partial<Reminder> = {}): Reminder => ({ tenantId: "t", deviceToken: "d1", collapseKey: "k", title: "a", body: "b", sendAt: "2027-01-01T07:00:00Z", ...more });
const channel = (name: string, send: Channel["send"], cost = 10n): Channel & { calls: number } => {
  const c = { name, microUsdPerMessage: cost, calls: 0, send: (x: Reminder) => { c.calls++; return send(x); } };
  return c;
};
const ok = async () => "sent" as const;
const broken = async (): Promise<never> => { throw new Error("down"); };

test("falls over to the second channel, and stops calling a dead one", async () => {
  const a = channel("a", broken), b = channel("b", ok);
  const s = new ReminderSender([a, b], 10_000n);
  for (let i = 0; i < 5; i++) assert.deepEqual(await s.send(r({ deviceToken: `d${i}` })), { status: "sent", channel: "b" });
  assert.deepEqual([a.calls, b.calls], [3, 5]);
  assert.equal(s.spentMicroUsd, 50n);
});
test("parallel sends cannot pass the spending cap", async () => {
  const a = channel("a", ok);
  const s = new ReminderSender([a], 30n);
  const results = await Promise.all(Array.from({ length: 8 }, (_, i) => s.send(r({ deviceToken: `d${i}` }))));
  assert.equal(results.filter((x) => x.status === "sent").length, 3);
  assert.equal(results.filter((x) => x.status === "over-budget").length, 5);
});
test("an unregistered device is not tried again", async () => {
  const a = channel("a", async () => "unregistered");
  const s = new ReminderSender([a], 1000n);
  await s.send(r()); await s.send(r());
  assert.equal(a.calls, 1);
});
test("only the latest reminder with one collapse key goes out", async () => {
  const s = new ReminderSender([channel("a", ok)], 1000n);
  const out = await s.sendBatch([r(), r({ sendAt: "2027-01-02T07:00:00Z" }), r({ tenantId: "t2" })]);
  assert.deepEqual(out.map((o) => o.status), ["superseded", "sent", "sent"]);
});
test("code requests: country list, number format, and each limit", () => {
  let now = 0;
  const s = new OtpShield(["+20", "+44", "+1"], { phone: 2, ip: 3, prefix: 4, all: 5 }, () => now);
  const ask = (phoneE164: string, ip: string) => { const x = s.allow({ phoneE164, ip }); return x.ok ? "ok" : x.reason; };
  assert.equal(ask("01000000000", "a"), "bad-number");
  assert.equal(ask("+88200000000", "a"), "country");
  assert.deepEqual([1, 2, 3].map(() => ask("+201000000001", "a")), ["ok", "ok", "phone"]);
  assert.deepEqual([ask("+201000000002", "a"), ask("+201000000003", "a")], ["ok", "ip"]);
  assert.deepEqual([ask("+201000000004", "b"), ask("+201000000005", "c")], ["ok", "prefix"]);
  assert.deepEqual([ask("+447000000001", "d"), ask("+447100000001", "e")], ["ok", "all"]);
  now = 3_600_001;
  assert.equal(ask("+201000000001", "a"), "ok");
});
