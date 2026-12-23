/** Pictures of the running product with the sample people in it, for the README and the design notes: npm run design:screenshots [folder] */
import { execFile } from "node:child_process";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { SAMPLES, SAMPLE_PASSWORD, TEAM, seedDemo } from "../../api/src/seed-demo.ts";
import { siteRoutes } from "../../api/src/site.ts";
import { go, openStage, signUp } from "../test/stage.mjs";

const out = process.argv[2] ?? new URL("../../../docs/design/screenshots", import.meta.url).pathname, run = promisify(execFile);
await mkdir(out, { recursive: true });
const SIZES = { desktop: { width: 1360, height: 900 }, phone: { width: 390, height: 844 } };
const stage = await openStage("shots", undefined, { demo: true });
await seedDemo(stage.db, stage.storageDir, () => {}, () => new Date("2026-12-23T12:00:00Z"));
let count = 0;
/** What a person sees without scrolling, twice as sharp, as WebP. */
async function take(page, name) {
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(150);
  const png = join(out, `${name}.png`);
  await page.screenshot({ path: png }); await run("convert", [png, "-quality", "82", "-define", "webp:method=6", join(out, `${name}.webp`)]); await rm(png); count++;
}
const signIn = async (page, email) => { await page.fill("#email", email); await page.fill("#password", SAMPLE_PASSWORD); await page.click("#go"); };
try {
  for (const lang of ["en", "ar"]) for (const [size, viewport] of Object.entries(SIZES)) {
    const options = { viewport, deviceScaleFactor: 2, locale: lang === "ar" ? "ar-EG" : "en-GB" }, name = (s) => `${s}-${size}-${lang}`;
    const site = await stage.visit({ ...options, path: "/demo" });
    if ((await site.page.getAttribute("html", "lang")) !== lang) await site.page.locator("[data-act=lang]").first().click();
    await take(site.page, name("website"));

    const { page, context } = await stage.visit(options);
    await signIn(page, SAMPLES[lang === "ar" ? "EG" : "GB"].owner[1]); await page.waitForSelector(".board"); await take(page, name("overview"));
    await page.locator(".todo-list li button").first().click(); await page.waitForSelector(".trace"); await take(page, name("page"));
    await page.locator("[data-act=confirm]").first().click(); await page.waitForSelector(".rate-form"); await page.locator(".rate-form").scrollIntoViewIfNeeded(); await page.fill("[data-rate=rate]", lang === "ar" ? "50.25" : "0.868"); await page.fill("[data-rate=source]", "SAMPLE");
    await page.click("[data-act=rate]"); await page.waitForSelector("[data-act=lock]"); await page.locator("[data-act=lock]").scrollIntoViewIfNeeded(); await take(page, name("confirm"));
    await go(page, "ledger", ".entry"); await page.locator(".entry summary").nth(1).click(); await take(page, name("ledger"));
    await go(page, "setaside", ".slip"); await take(page, name("set-aside"));
    await go(page, "calendar", ".dates"); await take(page, name("dates"));
    await go(page, "account", "#out"); await page.click("#to-history"); await page.waitForSelector(".events"); await page.click("#verify"); await page.waitForSelector(".proof .checked"); await take(page, name("history"));

    let release; const held = new Promise((r) => { release = r; });
    await page.route("**/v1/overview", async (r) => { await held; await r.continue(); });
    await page.click("#n-overview"); await page.waitForSelector("[aria-busy]"); await take(page, name("state-loading")); release(); await page.waitForSelector(".board"); await page.unroute("**/v1/overview");
    await page.route("**/v1/entries", (r) => r.fulfill({ status: 500, json: { error: { code: "INTERNAL", message: "" } } }));
    await go(page, "ledger", "#retry"); await take(page, name("state-error")); await page.unroute("**/v1/entries");
    await context.setOffline(true); await go(page, "calendar", "#retry"); await take(page, name("state-offline")); await context.setOffline(false);
    const fresh = await stage.visit(options); await signUp(fresh.page, { email: `${lang}-${size}@example.test`, country: "GB", name: { en: { desktop: "Jonas Reed", phone: "Maya Lindqvist" }, ar: { desktop: "مريم عادل", phone: "سامي حداد" } }[lang][size] }); await go(fresh.page, "documents", ".adder"); await take(fresh.page, name("state-empty"));

    const staff = await stage.visit({ ...options, path: "/admin" });
    await signIn(staff.page, TEAM[0][1]); await staff.page.waitForSelector(".counts"); await take(staff.page, name("admin"));
    await go(staff.page, "people", ".rows-list"); await take(staff.page, name("admin-people"));
    for (const v of [site, { context }, fresh, staff]) await v.context.close();
  }
  console.log(`${count} pictures in ${out}`);
} finally { await stage.close(); }
