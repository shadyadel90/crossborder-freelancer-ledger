/** Builds one self-contained page: real engine, real gateway, synthetic files, fonts and icons. */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { build, transform } from "esbuild";
import { inspect } from "@ledger/files";
import { toText } from "@ledger/files/to-text";
import type { EvalCase } from "../../evals/score.ts";
import { DOCUMENTS, type DemoDocument } from "./src/data.ts";

const run = promisify(execFile);
const root = new URL("../../", import.meta.url);
const at = (p: string) => new URL(p, root);
const json = async (p: string) => JSON.parse(await readFile(at(p), "utf8"));
const work = await mkdtemp(join(tmpdir(), "ledger-demo-"));

async function load(c: EvalCase, folder: string, preview: boolean): Promise<DemoDocument> {
  const path = at(`evals/${folder}/${c.file}`);
  const bytes = new Uint8Array(await readFile(path));
  const type = inspect(c.file, bytes);
  if (!type.ok) throw new Error(`${c.file}: ${type.refusal}`);
  let image: string | null = null;
  if (preview && type.mediaType !== "text/csv") {
    let source = path.pathname;
    if (type.mediaType === "application/pdf") {
      await run("pdftoppm", ["-r", "110", "-png", "-singlefile", source, join(work, c.id)]);
      source = join(work, `${c.id}.png`);
    }
    const out = join(work, `${c.id}.webp`);
    // Trim the empty part of a page, then keep a plain margin around what is left.
    await run("convert", [source, ...(type.mediaType === "application/pdf" ? ["-trim", "-bordercolor", "white", "-border", "36"] : []), "-resize", "820x", "-quality", "72", out]);
    image = `data:image/webp;base64,${(await readFile(out)).toString("base64")}`;
  }
  return {
    id: c.id, file: c.file, text: await toText(type.mediaType, bytes), image,
    kind: type.mediaType === "text/csv" ? "csv" : type.mediaType === "application/pdf" ? "pdf" : "photo",
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
}

const [dev, holdout, report] = await Promise.all([json("evals/cases/dev.json"), json("evals/cases/holdout.json"), json("evals/reports/mock-latest.json")]) as [EvalCase[], EvalCase[], { ranAt: string }];
const shown = new Set(Object.values(DOCUMENTS).flat().map((d) => d.id));
const documents = await Promise.all([...dev.map((c) => load(c, "fixtures", shown.has(c.id))), ...holdout.map((c) => load(c, "holdout", false))]);

const font = async (family: string, subset: string, weight: number) => {
  const file = await readFile(at(`node_modules/@fontsource/${family}/files/${family}-${subset}-${weight}-normal.woff2`));
  const range = subset === "arabic" ? "U+0600-06FF,U+0750-077F,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE80-FEFC" : "U+0000-00FF,U+2000-206F,U+20AC,U+2212,U+2215";
  return `@font-face{font-family:"${subset === "arabic" ? "Plex Arabic" : "Plex"}";font-weight:${weight};font-display:swap;unicode-range:${range};src:url(data:font/woff2;base64,${file.toString("base64")}) format("woff2")}`;
};
const fonts = (await Promise.all([400, 600].flatMap((w) => [font("ibm-plex-sans", "latin", w), font("ibm-plex-sans-arabic", "arabic", w)]))).join("\n");

const ICONS = ["files", "scissors-line-dashed", "book-open", "calendar", "list-checks", "file-text", "image", "sheet", "chevron-right", "arrow-left", "check", "lock", "triangle-alert", "x", "circle-dashed", "external-link", "layout-dashboard", "arrow-right"];
const icons = Object.fromEntries(await Promise.all(ICONS.map(async (name) => {
  const svg = await readFile(at(`node_modules/lucide-static/icons/${name}.svg`), "utf8");
  return [name, svg.replace(/<!--[\s\S]*?-->/g, "").replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/\s+/g, " ").trim()];
})));

const bundle = await build({
  entryPoints: [at("apps/demo/src/main.ts").pathname], bundle: true, minify: true, format: "iife", target: "es2022", write: false, charset: "utf8", legalComments: "inline",
  plugins: [{ name: "demo-data", setup(b) {
    b.onResolve({ filter: /^virtual:demo$/ }, () => ({ path: "demo", namespace: "demo" }));
    b.onLoad({ filter: /.*/, namespace: "demo" }, () => ({ loader: "json", contents: JSON.stringify({ documents, dev, holdout, report, icons }) }));
  } }],
});
const { code: css } = await transform(await readFile(at("apps/demo/src/styles.css"), "utf8"), { loader: "css", minify: true, charset: "utf8" });
const page = (await readFile(at("apps/demo/src/index.html"), "utf8"))
  .replace("/*STYLES*/", () => `${fonts}\n${css}`)
  .replace("/*SCRIPT*/", () => bundle.outputFiles[0]!.text.replaceAll("</script", "<\\/script").replaceAll("<!--", "<\\!--"));
await mkdir(at("apps/demo/dist/"), { recursive: true });
const kilobytes = Math.round(Buffer.byteLength(page) / 1024);
// The page opens from one file, so everything in it is downloaded at once. Raise this only on purpose.
const LIMIT = 600;
if (kilobytes > LIMIT) throw new Error(`The page is ${kilobytes} KB. The limit is ${LIMIT} KB.`);
await writeFile(at("apps/demo/dist/index.html"), page);
await rm(work, { recursive: true, force: true });
console.log(`apps/demo/dist/index.html, ${kilobytes} KB, ${documents.length} documents`);
