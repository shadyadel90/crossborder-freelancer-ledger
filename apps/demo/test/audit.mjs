/** Measures contrast, text size, target size and labels on every screen, in light and dark. Run npm run demo:build first. */
import chromium from "@sparticuz/chromium";
import { chromium as playwright } from "playwright-core";
// Unpacked once, before the browsers start together: on a clean machine they would write the same files at once.
const executablePath = await chromium.executablePath();

const measure = () => {
  const dot = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgb = (c) => { dot.clearRect(0, 0, 1, 1); dot.fillStyle = c; dot.fillRect(0, 0, 1, 1); return [...dot.getImageData(0, 0, 1, 1).data]; };
  const light = ([r, g, b]) => { const f = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const out = [];
  for (const e of document.querySelectorAll("body *")) {
    if (![...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) || e.closest(".sr,svg,script,style,option")) continue;
    const box = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!box.width || !box.height) continue;
    let ground = [255, 255, 255];
    for (let p = e; p; p = p.parentElement) { const c = rgb(getComputedStyle(p).backgroundColor); if (c[3] > 250) { ground = c; break; } }
    const [a, b] = [light(rgb(s.color)), light(ground)], ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const what = `${e.className || e.tagName} "${e.textContent.trim().slice(0, 24)}"`;
    if (ratio < 4.5) out.push(`contrast ${ratio.toFixed(2)} ${what}`);
    if (parseFloat(s.fontSize) < 12.9) out.push(`text ${s.fontSize} ${what}`);
  }
  for (const e of document.querySelectorAll("button, summary, input, select, nav a")) {
    const { width, height } = e.getBoundingClientRect();
    if (width && height < 43.9) out.push(`target ${Math.round(height)} high ${e.id || e.className || e.tagName}`);
    if (/INPUT|SELECT/.test(e.tagName) && !document.querySelector(`label[for="${e.id}"]`)) out.push(`no label ${e.id}`);
  }
  const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
  if (new Set(ids).size !== ids.length) out.push("an id is used twice");
  if (document.documentElement.scrollWidth > innerWidth) out.push("wider than the window");
  return out;
};
const found = (await Promise.all(["light", "dark"].flatMap((colorScheme) => [1360, 390].map(async (width) => {
  const browser = await playwright.launch({ executablePath, args: chromium.args, headless: true });
  const p = await browser.newPage({ viewport: { width, height: 900 }, colorScheme, reducedMotion: "reduce" });
  const out = [], look = async (name) => { await p.mouse.move(0, 0); out.push(...(await p.evaluate(measure)).map((x) => `${colorScheme} ${width} ${name}: ${x}`)); };
  await p.goto(new URL("../dist/index.html", import.meta.url).href); await p.waitForSelector(".hero");
  for (const lang of ["ar", "en"]) { await p.click(`#l-${lang}`); await p.waitForTimeout(60); await look(`website ${lang}`); await p.click("#trial-confirm"); await look(`website confirmed ${lang}`); }
  await p.click("#go-GB"); await p.waitForSelector(".board");
  for (const country of ["EG", "GB", "US"]) {
    await p.click(`#c-${country}`); await p.waitForTimeout(60);
    for (const view of ["overview", "documents", "ledger", "setaside", "calendar", "evals"]) { await p.evaluate((v) => { location.hash = v; }, view); await p.waitForTimeout(60); await look(`${view} ${country}`); }
  }
  await browser.close();
  return out;
})))).flat();
console.log(found.length ? found.join("\n") : "Every screen passes: contrast, text size, target size, labels, width");
process.exitCode = found.length ? 1 : 0;
