/** Saves the drawings of the iPhone screens as pictures: npm run design:iphone [folder] */
import { execFile } from "node:child_process";
import { mkdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import chromium from "@sparticuz/chromium";
import { chromium as playwright } from "playwright-core";
import { CSS, SCREENS, drawScreens } from "./screens.ts";

const out = process.argv[2] ?? new URL("../../../docs/design/iphone", import.meta.url).pathname, run = promisify(execFile);
await mkdir(out, { recursive: true });
const face = async (family: string, file: string, weight: number) => `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${(await readFile(new URL(`../../../node_modules/@fontsource/${file}`, import.meta.url))).toString("base64")})}`;
const fonts = (await Promise.all([400, 600].flatMap((w) => [face("Plex", `ibm-plex-sans/files/ibm-plex-sans-latin-${w}-normal.woff2`, w), face("Plex Arabic", `ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-${w}-normal.woff2`, w)]))).join("");
const browser = await playwright.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
let count = 0;
await Promise.all((["en", "ar"] as const).map(async (lang) => {
  const screens = await drawScreens(lang), page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  for (const [id] of SCREENS) {
    await page.setContent(`<!doctype html><html lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}"><style>${fonts}body{margin:0;font-family:Plex,"Plex Arabic",sans-serif}${CSS}</style>${screens[id]}`);
    await page.evaluate(() => document.fonts.ready);
    const wide = await page.evaluate(() => [...document.querySelectorAll(".phone *:not(pre):not(.back):not(h1)")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== "inline").map((e) => e.outerHTML.slice(0, 120)));
    if (wide.length) throw new Error(`${id} in ${lang} is wider than the phone: ${wide[0]}`);
    const png = join(out, `${id}-${lang}.png`);
    await page.locator(".drawing").screenshot({ path: png });
    await run("convert", [png, "-quality", "80", "-define", "webp:method=6", join(out, `${id}-${lang}.webp`)]); await rm(png); count++;
  }
}));
await browser.close();
console.log(`${count} drawings in ${out}`);
