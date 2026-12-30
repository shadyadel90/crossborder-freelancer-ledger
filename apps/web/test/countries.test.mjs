/** Someone in a country whose rules nobody has read: a ledger in their own money, no figure, no date, and a percentage of their own. Run npm run web:build first. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { byHand, go, openStage, signUp } from "./stage.mjs";
import { measure } from "../../../packages/ui/test/measure.mjs";

const texts = (page, selector) => page.locator(selector).allTextContents();
/** Contrast, sizes, targets and width, in both languages, on a phone. */
async function sound(page, name) {
  for (const [l, colorScheme] of [["#l-ar", "light"], ["#l-en", "dark"]]) { await page.click(l); await page.emulateMedia({ colorScheme }); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}${l.slice(1)}.png`, fullPage: true }); assert.deepEqual(await page.evaluate(measure), [], `${name} ${l}`); }
}
let stage;
before(async () => { stage = await openStage("web_countries"); });
after(() => stage.close());

test("the picker has every country by name, says how far its rules are, and follows the language", async () => {
  const { page, errors } = await stage.visit({ path: "/#sign-up" });
  await page.waitForSelector('#country option[value="BE"]', { state: "attached" });
  const all = await texts(page, "#country option");
  assert.equal(all.length, 244); assert.equal(all[0], "Country or territory"); assert.equal(all[1], "Afghanistan (no tax figure yet)");
  assert.ok(all.includes("United Kingdom (from official sources)")); assert.ok(all.includes("Egypt (general estimate)"));
  await page.fill("#name", "Sample Person"); await page.selectOption("#country", "BE"); await page.click("#l-ar");
  assert.equal(await page.inputValue("#country"), "BE"); assert.equal(await page.inputValue("#name"), "Sample Person");
  assert.ok((await texts(page, "#country option")).includes("بلجيكا (لا يوجد رقم ضريبي بعد)"));
  assert.deepEqual(errors, []);
});
test("a country without rules shows the income and no tax of zero, and a percentage of your own gives a figure", async () => {
  const { page, errors } = await stage.visit({ viewport: { width: 390, height: 844 } });
  await signUp(page, { email: "jp@example.test", country: "JP" });
  await byHand(page, "1005"); await page.click("#ok-hand"); await page.click("#k-hand"); await page.waitForSelector(".entry");
  assert.equal(await page.locator("#hand-open").count(), 1);
  await go(page, "overview", ".board");
  const home = await page.innerText(".slip"); assert.match(home, /Received in 2026/); assert.match(home, /1,005 JPY/); assert.match(home, /no tax figure/); assert.doesNotMatch(home, /Set aside/); await sound(page, "home");
  await go(page, "calendar", "main .state"); assert.match(await page.innerText("main"), /No dates are known/); assert.equal(await page.locator("time").count(), 0); await sound(page, "dates");
  await go(page, "setaside", ".slip"); assert.match(await page.innerText("main"), /our grouping and not the law/); await sound(page, "set-aside");
  await page.fill("#percent", "120"); await page.click("#own-use"); await page.waitForSelector('#percent[aria-invalid="true"]');
  await page.fill("#percent", "10"); await page.click("#own-use"); await page.waitForSelector(".own");
  assert.match(await page.innerText(".slip"), /101 JPY[^]*Your own percentage, 10%/); // 100.5 yen, half away from zero
  await go(page, "overview", ".board"); assert.match(await page.innerText(".slip"), /Set aside for tax[^]*101 JPY/);
  assert.deepEqual(errors, []);
});
test("two ways of counting: the figure follows the choice, with its sources beside it", async () => {
  const { page, errors } = await stage.visit();
  await signUp(page, { email: "ways@example.test", country: "EG" });
  await byHand(page, "600000"); await page.click("#ok-hand"); await page.click("#k-hand"); await page.waitForSelector(".entry");
  await go(page, "setaside", ".slip"); assert.match(await page.innerText(".slip"), /124,750\.00 EGP[^]*General estimate/);
  assert.match(await page.innerText("main"), /Not in this figure[^]*Social insurance[^]*No accountant has checked these rules/);
  await page.click("[data-fold=choose] > summary"); await page.click("#way-simplified"); await page.waitForFunction(() => /3,000\.00/.test(document.querySelector(".figure").textContent));
  await page.click("[data-fold=sources] > summary"); assert.ok((await page.locator(".sources a").count()) > 3); await sound(page, "ways");
  assert.deepEqual(errors, []);
});
