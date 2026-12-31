/** Putting an entry right, taking it out, and the question when two payments look like one. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { byHand, go, openStage, signUp } from "./stage.mjs";

let stage;
before(async () => { stage = await openStage("ledger"); });
after(() => stage.close());
const focus = (page) => page.evaluate(() => document.activeElement.id);
const counted = async (page) => { await go(page, "ledger", "#hand-open"); return page.locator(".entry:not(.old)").count(); };

test("the same payment is asked about, both answers work, and any field of an entry can be put right or the entry removed", async () => {
  const { page, errors } = await stage.visit();
  await signUp(page, { email: "right@example.test", country: "GB" });
  await byHand(page, "100"); await page.click("#ok-hand"); await page.click("#k-hand"); await page.waitForSelector(".entry");
  await byHand(page, "100"); await page.click("#ok-hand"); await page.click("#k-hand"); await page.waitForSelector("#sq-hand");
  assert.equal(await focus(page), "sq-hand"); assert.match(await page.textContent(".same"), /Is this the same payment\?[^]*This one[^]*Already in the ledger[^]*Added by hand/);
  await page.click("#sy-hand-0"); await page.waitForSelector("#hand-open"); assert.equal(await page.locator(".entry").count(), 1); assert.match(await focus(page), /^e-/);
  assert.match(await page.textContent("#say"), /Nothing was added/);
  await byHand(page, "100"); await page.click("#ok-hand"); await page.click("#k-hand"); await page.click("#sn-hand"); await page.waitForSelector("#hand-open");
  assert.equal(await counted(page), 2);

  // Every field of one entry, with a rate, because the new currency needs one.
  const act = async (name) => { if (!(await page.locator(`[data-act=${name}]:visible`).count())) await page.locator(".entry:not(.old) summary").first().click(); await page.locator(`[data-act=${name}]:visible`).first().click(); };
  await act("fix"); await page.click("#ok-fix"); await page.waitForFunction(() => /Nothing is different yet/.test(document.querySelector(".fix .alert")?.textContent ?? ""));
  await page.fill("#date-fix", "2026-04-05"); await page.fill("#description-fix", "Workshop"); await page.selectOption("#direction-fix", "out"); await page.fill("#amount-fix", "80"); await page.selectOption("#currency-fix", "USD"); await page.click("#ok-fix");
  await page.fill("#rate-fix", "0.75"); await page.fill("#source-fix", "Sample bank"); await page.click("#rt-fix"); await page.click("#k-fix"); await page.waitForSelector(".entry.old");
  assert.match(await focus(page), /^e-/); assert.match(await page.textContent(".entry:not(.old):has(details[open])"), /Workshop[^]*60\.00[^]*80\.00[^]*0\.75[^]*Sample bank/);
  // The rate alone.
  await act("fix"); await page.click("#ok-fix"); assert.equal(await page.inputValue("#rate-fix"), "0.75"); await page.fill("#rate-fix", "0.8"); await page.click("#rt-fix"); await page.fill("#reason-fix", "Paid at another bank"); await page.click("#rt-fix"); await page.click("#k-fix");
  await page.waitForFunction(() => document.querySelectorAll(".entry.old").length === 2); assert.match(await page.textContent(".entry:not(.old):has(details[open])"), /64\.00[^]*Paid at another bank/);

  await act("remove"); const field = await focus(page); assert.match(field, /^why-/); assert.match(await page.textContent(".fix"), /It stays in the history and no longer counts/);
  await page.locator("[data-act=remove-go]").click(); await page.waitForSelector(".fix .bad"); await page.fill(`#${field}`, "Not a client"); await page.locator("[data-act=remove-go]").click();
  await page.waitForFunction(() => document.querySelectorAll(".entry.old").length === 3); assert.equal(await counted(page), 1);
  assert.match(await page.textContent(".entry.old:has(details[open])"), /Removed[^]*Not a client/);
  await go(page, "history", ".events"); assert.match(await page.textContent(".events"), /Removed an entry[^]*Corrected an entry[^]*Said that a payment was another one[^]*Said that a payment was in the ledger already/);
  assert.deepEqual(errors, []);
});

test("in Arabic: a correction that makes two entries alike is asked about, and the repeat is removed", async () => {
  const { page, errors } = await stage.visit({ locale: "ar-EG", viewport: { width: 390, height: 844 } });
  await signUp(page, { email: "arabic@example.test", country: "EG", name: "شخص تجريبي" });
  for (const amount of ["100", "110"]) { await byHand(page, amount); await page.click("#ok-hand"); await page.click("#k-hand"); await page.waitForSelector("#hand-open"); }
  await page.locator(".entry summary").first().click(); await page.locator("[data-act=fix]:visible").click(); await page.fill("#amount-fix", (await page.inputValue("#amount-fix")) === "110.00" ? "١٠٠" : "١١٠");
  await page.click("#ok-fix"); await page.click("#k-fix"); await page.waitForSelector("#sq-fix"); assert.match(await page.textContent(".same"), /هل هذه هي الدفعة نفسها؟/);
  await page.click("#sy-fix-0"); await page.waitForSelector(".entry.old"); assert.equal(await page.locator(".entry:not(.old)").count(), 1); assert.match(await page.textContent(".entry.old"), /أُزيل/);
  assert.deepEqual(errors, []);
});
