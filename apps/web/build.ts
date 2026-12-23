/** Builds the web app into apps/web/dist: one page, one script, one style sheet and the fonts, each named by its content. */
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { build, transform } from "esbuild";
import { readFonts, readIcons, readStyles } from "@ledger/ui/assets";

const here = new URL("./", import.meta.url), out = new URL("dist/", here);
const named = (name: string, ext: string, bytes: Uint8Array | string) => `${name}.${createHash("sha256").update(bytes).digest("hex").slice(0, 10)}.${ext}`;
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const icons = await readIcons(["user", "plus", "download", "wifi-off", "log-out", "rotate-cw"]);
const script = (await build({
  entryPoints: [new URL("src/main.ts", here).pathname], bundle: true, minify: true, format: "iife", target: "es2022", write: false, charset: "utf8",
  plugins: [{ name: "icons", setup(b) {
    b.onResolve({ filter: /^virtual:icons$/ }, () => ({ path: "icons", namespace: "icons" }));
    b.onLoad({ filter: /.*/, namespace: "icons" }, () => ({ loader: "json", contents: JSON.stringify(icons) }));
  } }],
})).outputFiles[0]!.contents;
const faces = [];
for (const f of await readFonts()) { const file = named(f.file.replace(/\.woff2$/, ""), "woff2", f.bytes); await writeFile(new URL(file, out), f.bytes); faces.push(f.css(`/${file}`)); }
const { code: styles } = await transform(`${faces.join("\n")}\n${await readStyles()}\n${await readFile(new URL("src/web.css", here), "utf8")}`, { loader: "css", minify: true, charset: "utf8" });
const scriptName = named("app", "js", script), styleName = named("app", "css", styles);
await writeFile(new URL(scriptName, out), script);
await writeFile(new URL(styleName, out), styles);
await writeFile(new URL("index.html", out), (await readFile(new URL("src/index.html", here), "utf8")).replace("{{STYLES}}", `/${styleName}`).replace("{{SCRIPT}}", `/${scriptName}`));
console.log(`apps/web/dist, script ${Math.round(script.length / 1024)} KB, styles ${Math.round(styles.length / 1024)} KB`);
