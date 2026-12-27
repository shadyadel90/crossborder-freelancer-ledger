import assert from "node:assert/strict";
import { test } from "node:test";
import { PACKS } from "../src/packs/index.ts";
import { deadlinesFor, isIsoDate, reminderTimes, taxYearOf, taxYearRange, todayIn, upcomingDeadlines, zonedInstant } from "../src/index.ts";

const dates = (c: "EG" | "GB" | "US", y: number) => Object.fromEntries(deadlinesFor(PACKS[c], y).map((d) => [d.rule.id, d.date]));

test("US 2026 dates match IRS Publication 509 for 2027, weekend move included", () => {
  const d = dates("US", 2026);
  assert.equal(d["estimate-q4"], "2027-01-15");
  assert.equal(d["1099-nec"], "2027-02-01");
  assert.equal(d["annual-return"], "2027-04-15");
});
test("US dates move past holidays, as they did in years that are over", () => {
  // Emancipation Day kept on Friday 15 April. IRS Notice 2011-17 gives 18 April 2011, and 2022 fell the same way.
  assert.equal(dates("US", 2010)["annual-return"], "2011-04-18");
  assert.equal(dates("US", 2021)["annual-return"], "2022-04-18");
  // A Saturday, then the holiday kept on Monday 17 April 2023.
  assert.equal(dates("US", 2022)["annual-return"], "2023-04-18");
  // 15 January 2024 was the birthday of Martin Luther King, Jr.
  assert.equal(dates("US", 2023)["estimate-q4"], "2024-01-16");
  assert.equal(deadlinesFor(PACKS.US, 2023).find((d) => d.rule.id === "estimate-q4")!.movedFrom, "2024-01-15");
  assert.equal(dates("US", 2023)["annual-return"], "2024-04-15");
});
test("UK tax year 2025 to 2026 matches the dates on GOV.UK", () => {
  const d = dates("GB", 2025);
  assert.equal(d["online-return"], "2027-01-31");
  assert.equal(d["second-payment-on-account"], "2027-07-31");
  assert.equal(d["register"], "2026-10-05");
});
test("UK quarterly updates for 2026 to 2027", () => {
  const d = dates("GB", 2026);
  assert.deepEqual([d["mtd-q1"], d["mtd-q2"], d["mtd-q3"], d["mtd-q4"]], ["2026-08-07", "2026-11-07", "2027-02-07", "2027-05-07"]);
});
test("Egypt 2024 return matches the authority's notice", () => {
  assert.equal(dates("EG", 2024)["annual-return"], "2025-03-31");
});
test("the UK tax year turns on 6 April", () => {
  assert.equal(taxYearOf(PACKS.GB, "2026-04-05"), 2025);
  assert.equal(taxYearOf(PACKS.GB, "2026-04-06"), 2026);
  assert.deepEqual(taxYearRange(PACKS.GB, 2026), { start: "2026-04-06", end: "2027-04-05" });
});
test("days end at local midnight, in summer and winter time", () => {
  assert.equal(deadlinesFor(PACKS.GB, 2025).find((d) => d.rule.id === "second-payment-on-account")!.endsAt, "2027-07-31T23:00:00.000Z");
  assert.equal(deadlinesFor(PACKS.US, 2026).find((d) => d.rule.id === "annual-return")!.endsAt, "2027-04-16T05:00:00.000Z");
  assert.equal(zonedInstant("2027-01-31", "09:00:00", "Africa/Cairo").toISOString(), "2027-01-31T07:00:00.000Z");
});
test("reminders fire at 9 local", () => {
  const d = deadlinesFor(PACKS.US, 2026).find((x) => x.rule.id === "annual-return")!;
  assert.deepEqual(reminderTimes(d, PACKS.US, [1]), [{ days: 1, at: "2027-04-14T14:00:00.000Z" }]);
});
test("upcoming list is sorted and starts today", () => {
  for (const p of Object.values(PACKS)) {
    const list = upcomingDeadlines(p, "2026-12-23");
    assert.ok(list.length > 0);
    assert.ok(list.every((d, i) => d.date >= (list[i - 1]?.date ?? "2026-12-23")));
  }
});
test("date check rejects days that do not exist", () => {
  assert.ok(isIsoDate("2028-02-29"));
  for (const bad of ["2027-02-29", "2026-13-01", "26-1-1", "2026-04-31"]) assert.ok(!isIsoDate(bad));
});
test("today is the date in the person's country, not in UTC", () => {
  const justAfterMidnightInCairo = new Date("2026-12-22T22:30:00Z");
  assert.equal(todayIn(PACKS.EG, justAfterMidnightInCairo), "2026-12-23");
  assert.equal(todayIn(PACKS.US, justAfterMidnightInCairo), "2026-12-22");
});
