/**
 * Saves the built screens as design frames.
 *   node apps/demo/design/export-frames.ts <folder>
 * writes <folder>/frames (one self-contained HTML file per screen) and <folder>/canvas (artboards with image names in place of images).
 * Run npm run demo:build first. The frames are taken from the page itself, so they cannot drift from it.
 */
import chromium from "@sparticuz/chromium";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { type Page, chromium as playwright } from "playwright-core";
import { CSS, SCREENS as IPHONE, drawScreens } from "../../../mobile/ios/design/screens.ts";
// @ts-expect-error plain browser code, handed to the page as text
import { inline } from "./inline.js";

const out = resolve(process.argv[2] ?? "design-out");
await Promise.all(["frames", "canvas", "images"].map((d) => mkdir(join(out, d), { recursive: true })));
const built = new URL("../dist/index.html", import.meta.url);
const fonts = [...(await readFile(built, "utf8")).matchAll(/@font-face\{[^}]+\}/g)].map((m) => m[0].replace('"Plex Arabic"', '"IBM Plex Sans Arabic"').replace('"Plex"', '"IBM Plex Sans"')).join("\n");

type Lang = "ar" | "en";
const COUNTRY = { ar: "EG", en: "GB" } as const;
const all = async (p: Page, act: string) => { while (await p.locator(`[data-act=${act}]`).count()) await p.locator(`[data-act=${act}]`).first().click(); };
const nav = async (p: Page, view: string, wait: string) => { await p.evaluate((v) => { location.hash = v; }, view); await p.waitForSelector(wait); };
/** The screens, in the order a visitor meets them. Each step starts where the one before it stopped. */
const SCREENS: readonly { id: string; title: string; go: (p: Page, lang: Lang) => Promise<void> }[] = [
  { id: "website", title: "Website", go: async (p, lang) => { await p.click(`#l-${lang}`); } },
  { id: "website-confirmed", title: "Website, one line confirmed", go: async (p) => { await p.click("#trial-confirm"); } },
  { id: "dashboard", title: "Dashboard", go: async (p, lang) => { await p.click(`#go-${COUNTRY[lang]}`); await p.waitForSelector(".board"); } },
  { id: "document-copied", title: "Flow 1, copied and not checked", go: (p) => nav(p, "documents", ".docs") },
  { id: "document-confirmed", title: "Flow 2, confirmed by a person", go: (p) => all(p, "confirm") },
  { id: "document-locked", title: "Flow 3, locked in the ledger", go: (p) => all(p, "lock") },
  { id: "dashboard-after", title: "Dashboard after locking", go: (p) => nav(p, "overview", ".board") },
  { id: "ledger", title: "Ledger", go: (p) => nav(p, "ledger", ".ledger") },
  { id: "set-aside", title: "Set aside", go: (p) => nav(p, "setaside", ".work") },
  { id: "calendar", title: "Calendar", go: (p) => nav(p, "calendar", ".dates") },
  { id: "checks", title: "Checks", go: (p) => nav(p, "evals", ".sets") },
];
const DEVICES = { desktop: { width: 1360, height: 900 }, phone: { width: 390, height: 844 } } as const;
/** Where each link in the app leads, as a screen. */
const LINKS: Record<string, string> = { home: "website", overview: "dashboard", documents: "document-copied", ledger: "ledger", setaside: "set-aside", calendar: "calendar", evals: "checks" };

interface Frame { file: string; screen: string; title: string; device: string; lang: string; width: number; height: number }
const index: Frame[] = [];
const FAMILY = "font-family: 'IBM Plex Sans', 'IBM Plex Sans Arabic', 'Noto Sans', 'Noto Sans Arabic', system-ui, sans-serif";

async function save(name: string, title: string, shot: Record<string, any>, width: number, meta: Omit<Frame, "file" | "title" | "width" | "height">): Promise<void> {
  const h = shot.height, box = `position: relative; width: ${width}px; min-height: ${h}px; ${shot.body}; ${FAMILY}`;
  const inner = (w: string) => `<div lang="${shot.lang}" dir="${shot.dir}" style="${w}">${shot.html}</div>`;
  const head = `<!doctype html>\n<html lang="${shot.lang}" dir="${shot.dir}">\n<head>\n<meta charset="utf-8">\n<title>${title}</title>`;
  await writeFile(join(out, "frames", `${name}.html`), `${head}\n<meta name="viewport" content="width=${width}">\n<style>\n${fonts}\nbody{margin:0}\n${shot.basics}\n</style>\n</head>\n<body>\n${inner(box)}\n</body>\n</html>\n`);
  let html = inner(box.replace(`width: ${width}px`, "width: 100%"));
  for (const [uri, type, data] of new Set([...html.matchAll(/data:image\/(webp|png);base64,([A-Za-z0-9+/=]+)/g)])) {
    const image = `${createHash("sha256").update(data!).digest("hex").slice(0, 12)}.${type}`;
    await writeFile(join(out, "images", image), Buffer.from(data!, "base64"));
    html = html.replaceAll(uri!, `IMAGE:${image}`);
  }
  const suffix = `-${meta.device}-${meta.lang}`;
  html = html.replace(/href="#(\w+)"/g, (_, v: string) => (LINKS[v] ? `href="${LINKS[v]}${suffix}.dc.html"` : 'href="#"'));
  await writeFile(join(out, "canvas", `${name}.dc.html`), `<!doctype html>
<html lang="${shot.lang}">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;600&amp;family=IBM+Plex+Sans+Arabic:wght@400;600&amp;display=swap">
<style>
body{margin:0}
${shot.basics}
a:hover{text-decoration:underline}
</style>
</helmet>
${html}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${width},"height":${h}}}'>
class Component extends DCLogic {
renderVals() { return {}; }
}
</script>
</body>
</html>
`);
  index.push({ file: `${name}.html`, title, width, height: h, ...meta });
}

const browser = await playwright.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
await Promise.all((["desktop", "phone"] as const).flatMap((device) => (["ar", "en"] as const).map(async (lang) => {
  const size = DEVICES[device];
  const p = await browser.newPage({ viewport: { ...size }, colorScheme: "light", reducedMotion: "reduce" });
  await p.goto(built.href); await p.waitForSelector(".hero");
  for (const s of SCREENS) {
    await p.setViewportSize({ ...size });
    await s.go(p, lang);
    await p.mouse.move(0, 0);
    // As tall as its content, so the bar at the foot of a phone sits at the end of the frame.
    const tall = await p.evaluate(() => document.documentElement.scrollHeight);
    await p.setViewportSize({ width: size.width, height: Math.max(tall, size.height) });
    await save(`${s.id}-${device}-${lang}`, s.title, await p.evaluate(inline, "#app") as Record<string, any>, size.width, { screen: s.id, device, lang });
  }
  await p.close();
})));
const p = await browser.newPage({ viewport: { width: 1360, height: 900 }, colorScheme: "light" });
/** ICON:name in a foundations page becomes the drawing the app uses. */
const icon = async (html: string) => {
  for (const [token, name] of html.matchAll(/ICON:([a-z-]+)/g)) {
    const svg = await readFile(new URL(`../../../node_modules/lucide-static/icons/${name}.svg`, import.meta.url), "utf8");
    html = html.replace(token, svg.replace(/<!--[\s\S]*?-->/, "").replace(/<svg[\s\S]*?>/, '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">').trim());
  }
  return html;
};
const css = (await readFile(built, "utf8")).match(/<style>([\s\S]*?)<\/style>/)![1]!;
for (const [id, title] of [["foundations-colour", "Colour"], ["foundations-type", "Type, spacing and icons"], ["foundations-states", "Components and their states"]] as const) {
  await p.setViewportSize({ width: 1360, height: 900 });
  await p.setContent(`<!doctype html><style>${css}</style>${await icon(await readFile(new URL(`./${id}.html`, import.meta.url), "utf8"))}`);
  await p.evaluate(() => document.fonts.ready);
  const shot = await p.evaluate(inline, "#board") as Record<string, any>;
  await save(id, title, { ...shot, lang: "en", dir: "ltr" }, 1360, { screen: id, device: "desktop", lang: "en" });
}
// The iPhone app has never run, so its frames are drawings made from its source and say so.
for (const lang of ["ar", "en"] as const) {
  const drawings = await drawScreens(lang);
  await p.setViewportSize({ width: 390, height: 844 });
  for (const [id, title] of IPHONE) {
    await p.setContent(`<!doctype html><html lang="${lang}" dir="${lang === "ar" ? "rtl" : "ltr"}"><style>${fonts}body{margin:0;${FAMILY}}${CSS}</style><div id="board">${drawings[id]}</div></html>`);
    await p.evaluate(() => document.fonts.ready);
    const height = await p.evaluate(() => Math.ceil(document.querySelector("#board")!.getBoundingClientRect().height));
    await save(`iphone-${id}-phone-${lang}`, `iPhone drawing: ${title}`, { ...(await p.evaluate(inline, "#board") as Record<string, any>), height, lang, dir: lang === "ar" ? "rtl" : "ltr" }, 390, { screen: `iphone-${id}`, device: "phone", lang });
  }
}
await browser.close();
const order = [...SCREENS.map((s) => s.id), ...IPHONE.map(([id]) => `iphone-${id}`), "foundations-colour", "foundations-type", "foundations-states"];
index.sort((a, b) => order.indexOf(a.screen) - order.indexOf(b.screen) || a.device.localeCompare(b.device) || a.lang.localeCompare(b.lang));
await writeFile(join(out, "index.json"), `${JSON.stringify(index, null, 1)}\n`);
await writeFile(join(out, "frames", "index.md"), `# Design frames\n\nEach file is one built screen, saved from the running page. The files that begin with "iphone" are drawings made from the source of an app that has not been compiled yet. Fonts and images are inside it, and it needs no script. All figures are synthetic and the rates are illustrative.\n\n| File | Screen | Device | Language | Size |\n|---|---|---|---|---|\n${index.map((f) => `| ${f.file} | ${f.title} | ${f.device} | ${f.lang === "ar" ? "Arabic" : "English"} | ${f.width} x ${f.height} |`).join("\n")}\n`);
console.log(`${index.length} frames in ${out}`);
