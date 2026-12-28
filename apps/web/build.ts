/** Builds the web app into apps/web/dist: one page, one script, one style sheet and the fonts, each named by its content. */
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { build, transform } from "esbuild";
import { APP_NAME } from "@ledger/i18n";
import { readFonts, readIcons, readStyles } from "@ledger/ui/assets";

const here = new URL("./", import.meta.url), out = new URL("dist/", here);
const named = (name: string, ext: string, bytes: Uint8Array | string) => `${name}.${createHash("sha256").update(bytes).digest("hex").slice(0, 10)}.${ext}`;
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

const icons = await readIcons(["user", "users", "shield", "download", "wifi-off", "log-out", "rotate-cw", "globe", "layout-dashboard"]);
const bundle = async (entry: string) => (await build({
  entryPoints: [new URL(`src/${entry}.ts`, here).pathname], bundle: true, minify: true, format: "iife", target: "es2022", write: false, charset: "utf8",
  plugins: [{ name: "icons", setup(b) {
    b.onResolve({ filter: /^virtual:icons$/ }, () => ({ path: "icons", namespace: "icons" }));
    b.onLoad({ filter: /.*/, namespace: "icons" }, () => ({ loader: "json", contents: JSON.stringify(icons) }));
  } }],
})).outputFiles[0]!.contents;
const faces = [];
for (const f of await readFonts()) { const file = named(f.file.replace(/\.woff2$/, ""), "woff2", f.bytes); await writeFile(new URL(file, out), f.bytes); faces.push(f.css(`/${file}`)); }
const { code: styles } = await transform(`${faces.join("\n")}\n${await readStyles()}\n${await readFile(new URL("src/web.css", here), "utf8")}`, { loader: "css", minify: true, charset: "utf8" });
const styleName = named("app", "css", styles), page = (await readFile(new URL("src/index.html", here), "utf8")).replace("{{NAME}}", APP_NAME.en);
await writeFile(new URL(styleName, out), styles);
// Two pages with a script each. Nothing of the admin panel is sent to a freelancer.
for (const [entry, file] of [["main", "index.html"], ["admin", "admin.html"]] as const) {
  const script = await bundle(entry), name = named(entry, "js", script);
  await writeFile(new URL(name, out), script);
  await writeFile(new URL(file, out), page.replace("{{STYLES}}", `/${styleName}`).replace("{{SCRIPT}}", `/${name}`));
  console.log(`apps/web/dist/${file}, script ${Math.round(script.length / 1024)} KB, styles ${Math.round(styles.length / 1024)} KB`);
}
