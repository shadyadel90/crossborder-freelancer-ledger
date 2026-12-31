/** The published rate beside the fields: offered, taken by the person, and gone without a word when there is none. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { byHand, openStage, signUp } from "./stage.mjs";

let stage;
// Invented rates.
before(async () => {
  stage = await openStage("offer", () => new Date("2026-05-08T12:00:00Z"));
  await stage.db.keeper.query("SELECT app.rates_add('ecb', $1::jsonb)", [JSON.stringify([{ quote: "USD", day: "2026-05-05", rate: "1.25" }, { quote: "GBP", day: "2026-05-05", rate: "0.8" }])]);
  await stage.db.keeper.query("SELECT app.rates_add('treasury', $1::jsonb)", [JSON.stringify([{ quote: "GBP", day: "2026-03-31", rate: "0.7" }, { quote: "EGP", day: "2026-03-31", rate: "50" }])]);
});
after(() => stage.close());

test("an offer says where it is from, fills the fields only on a press, and stays away when there is none", async () => {
  const { page, errors } = await stage.visit();
  await signUp(page, { email: "offer@example.test", country: "GB" });
  await byHand(page, "100"); await page.selectOption("#currency-hand", "USD"); await page.click("#ok-hand"); await page.waitForSelector(".rate-offer");
  assert.match(await page.textContent(".rate-offer"), /1 USD = 0\.64 GBP[^]*European Central Bank, 5 May 2026[^]*through EUR/); assert.doesNotMatch(await page.textContent(".rate-offer"), /quarterly/);
  assert.equal(await page.inputValue("#rate-hand"), "", "nothing is filled before the press");
  await page.click("[data-act=offer]"); assert.deepEqual([await page.inputValue("#rate-hand"), await page.inputValue("#source-hand"), await page.inputValue("#asOf-hand")], ["0.64", "European Central Bank", "2026-05-05"]);
  assert.equal(await page.evaluate(() => document.activeElement.id), "rt-hand"); assert.equal(await page.locator("[data-act=offer]").count(), 0);
  await page.click("#rt-hand"); await page.click("#k-hand"); await page.waitForSelector(".entry"); assert.match(await page.textContent(".entry"), /64\.00/);

  await byHand(page, "10"); await page.selectOption("#currency-hand", "EGP"); await page.click("#ok-hand"); await page.waitForSelector(".rate-offer");
  assert.match(await page.textContent(".rate-offer"), /US Treasury, 31 Mar 2026[^]*quarterly rate/); assert.equal(await page.inputValue("#source-hand"), "", "a rate typed by hand is not from the bank of the offer before");
  await page.click("#l-ar"); assert.match(await page.textContent(".rate-offer"), /وزارة الخزانة الأمريكية[^]*ربع سنوي/); await page.click("#l-en");
  await page.click("#u-hand"); await page.selectOption("#currency-hand", "JPY"); await page.click("#ok-hand"); await page.waitForSelector("#rate-hand"); assert.equal(await page.locator(".rate-offer").count(), 0);
  await page.route("**/v1/rates?*", (r) => r.abort()); await page.click("#u-hand"); await page.selectOption("#currency-hand", "EGP"); await page.click("#ok-hand"); await page.waitForSelector("#rate-hand"); assert.equal(await page.locator(".rate-offer").count(), 0);
  assert.deepEqual(errors, []);
});
