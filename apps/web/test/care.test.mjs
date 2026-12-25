/** What must hold when things overlap: slow answers, two windows, a lost connection. Each of these went wrong once. */
import assert from "node:assert/strict";
import { after, before, test as run } from "node:test";
import { PASSWORD, addPage, go, openStage, signUp } from "./stage.mjs";

let stage;
before(async () => { stage = await openStage("care"); });
after(() => stage.close());
const test = (name, body) => run(name, async () => { try { await body(); } catch (e) { e.message += await stage.explain(); throw e; } });

const byHand = async (page, amount) => {
  await go(page, "ledger", "#hand-open"); await page.click("#hand-open");
  await page.fill("#date-hand", "2026-05-06"); await page.fill("#amount-hand", amount); await page.selectOption("#direction-hand", "in"); await page.fill("#description-hand", "Retainer");
};
test("typing while the check is on its way never locks a figure that was not shown", async () => {
  const { page, errors } = await stage.visit();
  await signUp(page, { email: "slow@example.test", country: "GB" }); await byHand(page, "100");
  const { promise: held, resolve: release } = Promise.withResolvers();
  await page.route("**/v1/preview", async (route) => { await held; await route.continue(); });
  await page.click("#ok-hand"); await page.fill("#amount-hand", "1000"); release();
  await page.waitForResponse("**/v1/preview"); await page.unroute("**/v1/preview");
  await page.waitForSelector("#ok-hand:not([disabled])"); assert.equal(await page.locator("#k-hand").count(), 0, "the answer was about another amount");
  await page.click("#ok-hand"); await page.waitForSelector("#k-hand"); assert.match(await page.textContent(".hand"), /1,000\.00/);
  await page.click("#k-hand"); await page.waitForSelector(".entry"); assert.match(await page.textContent(".entry"), /1,000\.00/);
  assert.deepEqual(errors, []);
});

test("two windows: a line locked in one is locked in the other, and a new person never gets the old one's work", async () => {
  const one = await stage.visit(), two = await one.context.newPage();
  await signUp(one.page, { email: "first@example.test", country: "GB" }); await addPage(one.page, "d08-statement-gbp.pdf");
  await two.goto(one.page.url()); await two.waitForSelector("[data-act=confirm]"); await two.locator("[data-act=confirm]").first().click(); await two.waitForSelector("[data-act=lock]"); await two.click("[data-act=lock]"); await two.waitForSelector(".line .stamp");
  await go(one.page, "overview", ".board"); await one.page.goBack(); await one.page.click("#ln-back"); await one.page.waitForSelector(".line .stamp");

  await byHand(one.page, "77"); await one.page.click("#ok-hand"); await one.page.waitForSelector("#k-hand");
  await go(two, "account", "#out"); await two.click("#out"); await two.waitForSelector("#go");
  await signUp(two, { email: "second@example.test", country: "GB", name: "Second Person" });
  await one.page.click("#k-hand"); await one.page.waitForFunction(() => /Someone else signed in/.test(document.querySelector("main .alert")?.textContent ?? ""));
  assert.match(await one.page.textContent(".app"), /Second Person/);
  await go(two, "ledger", "main .state"); assert.equal(await two.locator(".entry").count(), 0);
  assert.deepEqual(one.errors, []);
});

test("signing out without a connection says that it did not happen, and leaves no page behind when it does", async () => {
  const { page, context, errors } = await stage.visit();
  await signUp(page, { email: "leaving@example.test", country: "GB" }); await addPage(page, "d08-statement-gbp.pdf");
  const file = `/v1/documents/${page.url().split("/").at(-1)}/page?page=1`;
  await go(page, "account", "#out"); await context.setOffline(true); await page.click("#out");
  await page.waitForFunction(() => /still signed in/.test(document.querySelector("main .alert")?.textContent ?? ""));
  await context.setOffline(false); await page.click("#retry"); await page.waitForSelector("#out"); await page.click("#out"); await page.waitForSelector("#go");
  assert.equal(await page.evaluate((u) => fetch(u).then((r) => r.status), file), 401);
  assert.equal(await page.evaluate((u) => fetch(u, { cache: "only-if-cached", mode: "same-origin" }).then((r) => r.status, () => "nothing kept"), file) === 200, false);
  assert.deepEqual(errors, []);
});

test("a recovery code is shown even when the next answer never comes, and can be replaced", async () => {
  const { page, errors } = await stage.visit();
  await page.route("**/v1/me", (route) => route.abort());
  await page.click('a[href="#sign-up"]'); await page.fill("#name", "Sample Person"); await page.fill("#email", "code@example.test"); await page.fill("#password", PASSWORD); await page.selectOption("#country", "GB"); await page.click("#go");
  const code = (await page.textContent("#recovery-code")).trim(); assert.match(code, /^[0-9A-Z-]{23}$/);
  await page.unroute("**/v1/me"); await page.click("#saved"); await page.waitForSelector(".board");
  await go(page, "account", "#new-code"); await page.fill("#again", PASSWORD); await page.click("#new-code");
  const next = (await page.textContent("#recovery-code")).trim(); assert.notEqual(next, code); await page.click("#saved"); await page.waitForSelector("#new-code");
  assert.deepEqual(errors, []);
});
