import { readdirSync, readFileSync } from "node:fs";
/** From a suggestion to an accountant who can look, with the team in between. Three browsers, one server. Run npm run web:build first. */
import assert from "node:assert/strict";
import { after, before, test as run } from "node:test";
import { FIRST, PASSWORD, byHand, go, openStage, signUp } from "./stage.mjs";

let stage;
before(async () => { stage = await openStage("web_help"); });
after(() => stage.close());
const rules = new URL("../../../packages/domain/rules/", import.meta.url);
const OFFICIAL = readdirSync(rules).filter((f) => /^[A-Z]{2}-2026\.json$/.test(f) && JSON.parse(readFileSync(new URL(f, rules), "utf8")).level === "official").length;
const test = (name, body) => run(name, async () => { try { await body(); } catch (e) { e.message += await stage.explain(); throw e; } });

test("a question goes to the team, an accountant is suggested, and the owner lets them in", async () => {
  const owner = await stage.visit(), staff = await stage.visit({ path: "/admin" }), books = await stage.visit(), p = owner.page, s = staff.page;
  await signUp(p, { email: "ask@example.test", country: "EG" });
  await byHand(p, "600000"); await p.click("#ok-hand"); await p.click("#k-hand"); await p.waitForSelector(".entry");
  await go(p, "overview", "#n-tips"); assert.match(await p.innerText("#n-tips"), /: 4$/);
  await p.click("#n-tips"); await p.waitForSelector(".tips");
  assert.equal(await p.locator(".tips .way").count(), 4); assert.match(await p.innerText(".tips"), /500,000 EGP[^]*General information, not advice\.[^]*Source:/);
  await p.click("#away-books"); await p.waitForFunction(() => document.querySelectorAll(".tips .way").length === 3); assert.equal(await p.evaluate(() => document.activeElement.id), "tips");
  await p.reload(); await p.waitForSelector(".tips"); assert.equal(await p.locator(".tips .way").count(), 3, "it stays away");
  await p.click("#ask-simplified"); await p.waitForSelector("#question");
  assert.match(await p.innerText("main"), /Do not write account numbers[^]*Nobody is listed for Egypt yet/);
  await p.fill("#question", "Does it fit <b>my</b> work?"); await p.click("#go"); await p.waitForSelector("#help-close"); assert.match(await p.innerText("#help-state"), /Waiting for the team[^]*<b>my<\/b>/);

  await stage.addStaff("ada@staff.test", "Ada Sample"); await s.fill("#email", "ada@staff.test"); await s.fill("#password", FIRST); await s.click("#go"); await s.fill("#current", FIRST); await s.fill("#fresh", PASSWORD); await s.click("#change"); await s.waitForSelector(".counts");
  await go(s, "countries", ".wide"); assert.equal(await s.locator(".wide tbody tr").count(), 1); assert.match(await s.innerText(".wide tbody"), /Egypt\s+1\s+1\s+general estimate/);
  await s.selectOption("#show", "all"); await s.selectOption("#level", "official"); await s.click("#find"); assert.equal(await s.locator(".wide tbody tr").count(), OFFICIAL);
  await s.selectOption("#level", ""); await s.fill("#byname", "egy"); await s.click("#find"); assert.equal(await s.locator(".wide tbody tr").count(), 1);
  await s.click('a[href="#requests/EG"]'); await s.waitForSelector(".said"); assert.match(await s.innerText(".rows-list"), /Nobody can be suggested/);
  await go(s, "accountants", "#add"); await s.fill("#name", "Sample accountant"); await s.selectOption("#place", "EG"); await s.fill("#licence", "SAMPLE-0001"); await s.fill("#issuer", "Sample register"); await s.fill("#languages", "ar, en"); await s.fill("#checked", "2026-12-20"); await s.click("#add"); await s.waitForSelector("[data-act=sign]");
  await s.click("[data-act=sign]"); await s.waitForSelector(".rows-list .alert"); await s.locator(".offer input").fill("2026-12-21"); await s.click("[data-act=sign]"); await s.waitForSelector("[data-act=sign]", { state: "detached" });
  await go(s, "requests", "[data-act=offer]"); await s.click("[data-act=offer]"); await s.waitForSelector("main .state");

  await go(p, "setaside", "#signed"); assert.match(await p.innerText("main"), /Checked by Sample accountant, licence SAMPLE-0001, on 21 December 2026, for version 2026\.1\s+Sample accountant\. This is not a real person\.\s+No accountant has checked these rules/);
  await go(p, "help", "#help-accept"); assert.match(await p.innerText("main"), /not a real person[^]*SAMPLE-0001[^]*Sample register[^]*Arabic and English[^]*Ada Sample, 20 Dec 2026/);
  await p.click("#help-accept"); const code = (await p.textContent("#invitation-code")).trim(); assert.match(await p.innerText("main"), /Nothing is sent from here/);
  const b = books.page; await b.click('a[href="#sign-up"]'); await b.click('a[href="#join"]'); await b.fill("#code", code); await b.fill("#name", "Sample accountant"); await b.fill("#email", "books@example.test"); await b.fill("#password", PASSWORD); await b.click("#go"); await b.click("#saved"); await b.waitForSelector(".board");
  await go(b, "setaside", ".tips"); assert.equal(await b.locator("[data-act=away]").count(), 0); await b.click("#to-help"); await b.waitForSelector(".said"); assert.equal(await b.locator("main button").count(), 0);
  await p.click("#help-close"); await p.waitForSelector("#question");
  await go(p, "history", ".events"); assert.match(await p.innerText(".events"), /Closed the request[^]*Let an accountant in[^]*Suggested an accountant[^]*Asked for an accountant/);
  assert.deepEqual([...owner.errors, ...staff.errors, ...books.errors], []);
});
