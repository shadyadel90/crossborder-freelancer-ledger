import chromium from "@sparticuz/chromium"; import { chromium as pw } from "playwright-core"; import { mkdirSync, writeFileSync } from "node:fs";
mkdirSync("shots", { recursive: true });
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true }), boxes = {};
for (const [size, viewport] of [["phone", { width: 390, height: 844 }], ["desk", { width: 1360, height: 850 }]]) {
  const p = await (await b.newContext({ viewport, deviceScaleFactor: 2, locale: "en-GB", reducedMotion: "reduce" })).newPage(); p.setDefaultTimeout(8000);
  let n = 0;
  const snap = async (name, tap) => { await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(250); const k = `${size}-${String(n++).padStart(2, "0")}-${name}`; await p.screenshot({ path: `shots/${k}.png` }); let box = null; if (tap) box = await p.locator(tap).first().boundingBox().catch(() => null); boxes[k] = { tap, box, text: (await p.innerText("body")).replace(/\s+/g, " ").slice(0, 700) }; };
  const step = async (name, f) => { try { await f(); } catch (e) { console.log("MISS", size, name, String(e).slice(0, 300)); await snap("miss-" + name).catch(() => {}); } };
  await p.goto(new URL("./apps/demo/dist/index.html", import.meta.url).href); await p.waitForSelector(".hero");
  await step("site", async () => { await snap("site"); await p.locator("#trial-confirm").scrollIntoViewIfNeeded(); await snap("trial", "#trial-confirm"); await p.click("#trial-confirm"); await snap("trial-ok", "#trial-lock"); await p.click("#trial-lock"); await snap("trial-saved"); });
  await step("board", async () => { await p.click("#go-GB"); await p.waitForSelector(".board"); await p.evaluate(() => scrollTo(0, 0)); await snap("home", ".todo-list li button"); });
  await step("line", async () => { await p.locator(".todo-list li button").first().click(); await p.waitForSelector(".line"); await snap("doc", "[data-act=confirm]");
    for (let i = 0; i < 6; i++) { await p.locator("[data-act=confirm]").first().scrollIntoViewIfNeeded(); await snap("line" + i, "[data-act=confirm]"); await p.locator("[data-act=confirm]").first().click(); await p.locator("[data-act=lock]").first().scrollIntoViewIfNeeded(); await snap("lands" + i, "[data-act=lock]"); await p.locator("[data-act=lock]").first().click(); await p.waitForTimeout(200); await snap("in" + i, "#ln-on"); if (!(await p.locator("#ln-on").count())) break; await p.click("#ln-on"); } });
  await step("after", async () => { await p.click("#n-overview"); await p.waitForSelector(".board"); await p.evaluate(() => scrollTo(0, 0)); await snap("home-after", "#n-setaside"); });
  await step("aside", async () => { await p.click("#n-setaside"); await p.waitForSelector(".slip"); await p.evaluate(() => scrollTo(0, 0)); await snap("setaside"); });
  await step("ledger", async () => { await p.click("#n-ledger"); await p.waitForSelector(".entry"); await p.evaluate(() => scrollTo(0, 0)); await snap("ledger"); await p.locator(".entry summary").first().click(); await snap("entry"); });
  await step("dates", async () => { await p.click("#n-calendar"); await p.waitForSelector(".dates"); await p.evaluate(() => scrollTo(0, 0)); await snap("dates"); });
  await step("inject", async () => { await p.click("#n-overview"); await p.waitForSelector(".board"); await p.click("#n-documents"); await p.waitForSelector(".docs"); await snap("docs"); const inj = await p.locator('[id^="d-"]').evaluateAll((x) => x.map((e) => e.id + ":" + e.textContent.trim().slice(0, 60))); console.log(size, inj.join(" | ")); });
}
writeFileSync("shots/boxes.json", JSON.stringify(boxes, null, 1)); await b.close();
