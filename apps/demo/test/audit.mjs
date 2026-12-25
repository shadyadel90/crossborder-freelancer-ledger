/** Measures contrast, text size, target size and labels on every screen, in light and dark. Run npm run demo:build first. */
import chromium from "@sparticuz/chromium";
import { chromium as playwright } from "playwright-core";
import { measure } from "../../../packages/ui/test/measure.mjs";
// Unpacked once, before the browsers start together: on a clean machine they would write the same files at once.
const executablePath = await chromium.executablePath();

const found = (await Promise.all(["light", "dark"].flatMap((colorScheme) => [1360, 390].map(async (width) => {
  const browser = await playwright.launch({ executablePath, args: chromium.args, headless: true });
  const p = await browser.newPage({ viewport: { width, height: 900 }, colorScheme, reducedMotion: "reduce" });
  const out = [], look = async (name) => { await p.mouse.move(0, 0); out.push(...(await p.evaluate(measure)).map((x) => `${colorScheme} ${width} ${name}: ${x}`)); };
  await p.goto(new URL("../dist/index.html", import.meta.url).href); await p.waitForSelector(".hero");
  for (const lang of ["ar", "en"]) { if ((await p.getAttribute("html", "lang")) !== lang) await p.click(`#l-${lang}`); await p.waitForTimeout(60); await look(`website ${lang}`); await p.click("#trial-confirm"); await look(`website confirmed ${lang}`); }
  await p.click("#go-GB"); await p.waitForSelector(".board");
  for (const country of ["EG", "GB", "US"]) {
    await p.selectOption("#country", country); await p.waitForTimeout(60);
    for (const view of ["overview", "documents", "ledger", "setaside", "calendar", "evals"]) { await p.evaluate((v) => { location.hash = v; }, view); await p.waitForTimeout(60); await look(`${view} ${country}`); }
    await p.evaluate(() => { location.hash = "documents"; }); await p.waitForSelector("#back"); await p.click("#back"); await look(`list ${country}`); await p.locator(".file").first().click(); await p.click("[data-act=edit-line]"); await look(`fields ${country}`);
  }
  await browser.close();
  return out;
})))).flat();
console.log(found.length ? found.join("\n") : "Every screen passes: contrast, text size, target size, labels, width");
process.exitCode = found.length ? 1 : 0;
