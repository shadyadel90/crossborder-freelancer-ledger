/** The dates in a calendar and in the browser, on a day when one of them is near. Run npm run web:build first. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, test as run } from "node:test";
import { measure } from "../../../packages/ui/test/measure.mjs";
import { byHand, go, openStage, signUp } from "./stage.mjs";

let stage;
before(async () => { stage = await openStage("web_reminders", () => new Date("2027-01-20T12:00:00Z")); });
after(() => stage.close());
const test = (name, body) => run(name, async () => { try { await body(); } catch (e) { e.message += await stage.explain(); throw e; } });

test("a person chooses the days, gets a private address once, and is told once a day in the browser", async () => {
  const { page: p, context, errors } = await stage.visit();
  // A headless browser shows no notice, so this one writes them down. The page asks for permission only when pressed.
  await context.addInitScript(() => {
    window.told = []; window.asked = 0;
    window.Notification = class { static get permission() { return localStorage.getItem("test.allowed") ?? "default"; } static async requestPermission() { window.asked++; localStorage.setItem("test.allowed", "granted"); return "granted"; } constructor(title, o) { window.told.push(`${title}. ${o.body}`); } };
  });
  await p.reload(); await signUp(p, { email: "remind@example.test", country: "GB" });
  assert.equal(await p.locator("#n-due").count(), 0, "off until it is chosen");
  await go(p, "calendar", "#reminders"); assert.match(await p.innerText("main"), /This server does not send email yet/); assert.equal(await p.locator("#web-on").count(), 0);
  await p.selectOption("#days-ahead", "14"); await p.focus("#days-save"); await p.keyboard.press("Enter"); await p.waitForSelector("#web-on");
  assert.equal(await p.evaluate(() => window.asked), 0);

  const [file] = await Promise.all([p.waitForEvent("download"), p.click("#dates-file")]); assert.equal(file.suggestedFilename(), "tax-dates-gb.ics");
  await p.click("#link-make"); await p.waitForSelector("#calendar-address"); assert.equal(await p.evaluate(() => document.activeElement.id), "calendar-address");
  const address = await p.innerText("#calendar-address"); assert.match(await p.innerText("#reminders"), /Whoever has it can see these dates/);
  const text = await (await fetch(address)).text(); assert.match(text, /20270131/); assert.match(text, /TRIGGER:-P13DT15H/);
  await p.reload(); await p.waitForSelector("#link-end"); assert.equal(await p.locator("#calendar-address").count(), 0, "shown once");
  await p.click("#link-end"); await p.waitForFunction(() => document.activeElement.id === "link-make"); assert.equal((await fetch(address)).status, 404);

  await p.click("#web-on"); await p.waitForSelector("#web-off"); const told = await p.evaluate(() => window.told);
  assert.ok(told.length > 0 && told.every((x) => /in 11 days$/.test(x)), told.join()); assert.equal(await p.evaluate(() => window.asked), 1);
  await go(p, "overview", "#n-due"); assert.match(await p.innerText("#n-due"), /Due soon: \d[^]*in 11 days/); assert.equal(await p.evaluate(() => window.told.length), told.length);
  await p.reload(); await p.waitForSelector("#n-due"); assert.deepEqual(await p.evaluate(() => window.told), [], "not twice in a day");
  await byHand(p, "100"); await p.click("#ok-hand"); await p.click("#k-hand"); await p.waitForSelector(".entry"); await go(p, "overview", "#n-due");
  await p.click("#l-ar"); await p.click("#n-due"); await p.waitForSelector("#reminders"); assert.match(await p.innerText("#reminders"), /التذكيرات/);
  await p.click("#email-on"); await p.waitForFunction(() => document.activeElement.id === "email-off"); assert.match(await p.innerText("#by-email"), /لا يرسل بريدًا بعد/); await p.reload(); await p.click("#email-off"); await p.waitForSelector("#email-on");
  await p.click("#web-off"); await p.waitForSelector("#web-on"); assert.deepEqual(errors, []);
});
for (const lang of ["en", "ar"]) test(`the reminders are clean for axe and for our own measurements, on a narrow screen too, ${lang}`, async () => {
  const { page: p } = await stage.visit({ viewport: { width: 320, height: 640 }, locale: lang === "ar" ? "ar-EG" : "en-GB", bypassCSP: true }), found = [];
  await signUp(p, { email: `clean-${lang}@example.test`, country: "GB" }); await go(p, "calendar", "#reminders");
  await p.selectOption("#days-ahead", "14"); await p.click("#days-save"); await p.waitForSelector("#web-on, #web-denied"); await p.click("#link-make"); await p.waitForSelector("#calendar-address");
  await p.addScriptTag({ path: createRequire(import.meta.url).resolve("axe-core/axe.min.js") });
  for (const view of ["calendar", "overview"]) {
    if (view === "overview") await go(p, view, "#n-due");
    for (const colorScheme of ["light", "dark"]) {
      await p.emulateMedia({ colorScheme }); await p.mouse.move(0, 0); found.push(...await p.evaluate(measure));
      found.push(...(await p.evaluate(() => window.axe.run(document, { resultTypes: ["violations"] }))).violations.flatMap((v) => v.nodes.map((n) => `${v.id} ${n.target}`)));
    }
    if (await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) found.push(`${view} is wide`);
    if (view === "calendar" && process.env.PICTURES) await p.screenshot({ path: `${process.env.PICTURES}/${lang}.png`, fullPage: true });
  }
  assert.deepEqual(found, []);
});
