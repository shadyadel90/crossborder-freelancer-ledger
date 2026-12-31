/** Builds one self-contained page: real engine, real gateway, synthetic files, fonts and icons. */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { build, transform } from "esbuild";
import { inspect } from "@ledger/files";
import { toText } from "@ledger/files/to-text";
import { APP_NAME } from "@ledger/i18n";
import { readFonts, readIcons, readStyles } from "@ledger/ui/assets";
import type { EvalCase } from "../../evals/score.ts";
import { DOCUMENTS, type DemoDocument } from "./src/data.ts";
import { REGIONS, RULES } from "./src/rules.ts";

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

const [dev, holdout, report] = await Promise.all([json("evals/cases/dev.json"), json("evals/cases/holdout.json"), json("evals/reports/mock-latest.json")]) as [EvalCase[], EvalCase[], { ranAt: string; sets: object; gates: { pass: boolean }[] }];
const shown = new Set(Object.values(DOCUMENTS).flat().map((d) => d.id));
// One after the other: the reader turns a burst away.
const documents: Awaited<ReturnType<typeof load>>[] = [];
for (const c of dev) documents.push(await load(c, "fixtures", shown.has(c.id)));
for (const c of holdout) documents.push(await load(c, "holdout", false));

// Only what the page shows of the report. The words of each gate are in the page already.
const saved = { ranAt: report.ranAt, sets: report.sets, gates: report.gates.map(({ pass }) => ({ pass })) };
const [fonts, icons, styles] = await Promise.all([readFonts(), readIcons(), readStyles()]);
const faces = fonts.map((f) => f.css(`data:font/woff2;base64,${f.bytes.toString("base64")}`)).join("\n");

/** Words that only the web app says: signing in, the account, the accountant, the history, the panel, suggestions, reminders, two payments that look like one, taking an entry out, email, an offered rate, and what only a server refuses. The page has no such screens, and a test asks for every other word it uses. */
const ELSEWHERE = /^\s*"(?:(?:adm|acct|hist|ev|people|join|code|up|back|in|check|pick|tip|help|rem|same|remove|mail|offer)\.[\w.]+|err\.(?:OTHER_PERSON|WRONG_SIGN_IN|WRONG_CODE|EMAIL_TAKEN|SIGN_IN|WRONG_INVITATION|TOO_MANY_INVITATIONS|SECOND_PERSON|SUSPENDED|ADMIN_ONLY|NOT_YOURSELF|NEW_PASSWORD|SAME_PASSWORD|ONE_REQUEST|TOO_MANY_REQUESTS|HELP_STEP|WRONG_ACCOUNTANT|ALREADY_LISTED|ALREADY_SIGNED|UNKNOWN_RULES|DAYS_NEEDED|SAME_PAYMENT|NOTE_NEEDED|READ_ONLY|STILL_IN))": (?:"(?:[^"\\]|\\.)*"|`[^`]*`),$/gm;
/** Like JSON, with whole numbers of any size. */
const literal = (v: unknown): string => typeof v === "bigint" ? `${v}n` : Array.isArray(v) ? `[${v.map(literal).join()}]` : v && typeof v === "object" ? `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}:${literal(x)}`).join()}}` : JSON.stringify(v);
const bundle = await build({
  entryPoints: [at("apps/demo/src/main.ts").pathname], bundle: true, minify: true, format: "iife", target: "es2022", write: false, charset: "utf8", legalComments: "inline",
  plugins: [{ name: "less", setup(b) {
    b.onLoad({ filter: /i18n\/src\/(en|ar)\.ts$/ }, async ({ path }) => ({ loader: "ts", contents: (await readFile(path, "utf8")).replace(ELSEWHERE, "") }));
    // The files are read and checked here, so the page carries what came out and not the reader. It shows no suggestion yet and tests no example.
    b.onLoad({ filter: /demo\/src\/rules\.ts$/ }, () => ({ loader: "js", contents: `export const REGIONS = ${literal(REGIONS)}; export const RULES = ${literal(Object.fromEntries(Object.entries(RULES).map(([c, r]) => [c, { ...r, suggestions: [], examples: [] }])))};` }));
  } }, { name: "demo-data", setup(b) {
    b.onResolve({ filter: /^virtual:demo$/ }, () => ({ path: "demo", namespace: "demo" }));
    b.onLoad({ filter: /.*/, namespace: "demo" }, () => ({ loader: "json", contents: JSON.stringify({ documents, dev, holdout, report: saved, icons }) }));
  } }],
});
const { code: css } = await transform(styles, { loader: "css", minify: true, charset: "utf8" });
const page = (await readFile(at("apps/demo/src/index.html"), "utf8"))
  .replace("{{NAME}}", APP_NAME.en)
  .replace("/*STYLES*/", () => `${faces}\n${css}`)
  .replace("/*SCRIPT*/", () => bundle.outputFiles[0]!.text.replaceAll("</script", "<\\/script").replaceAll("<!--", "<\\!--"));
await mkdir(at("apps/demo/dist/"), { recursive: true });
const kilobytes = Math.round(Buffer.byteLength(page) / 1024);
// The page opens from one file, so everything in it is downloaded at once. Raise this only on purpose.
const LIMIT = 600;
if (kilobytes > LIMIT) throw new Error(`The page is ${kilobytes} KB. The limit is ${LIMIT} KB.`);
await writeFile(at("apps/demo/dist/index.html"), page);
// A host reads these from the folder it is given: Cloudflare the first, Vercel the second.
for (const name of ["_headers", "vercel.json"]) await copyFile(at(`apps/demo/host/${name}`), at(`apps/demo/dist/${name}`));
await rm(work, { recursive: true, force: true });
console.log(`apps/demo/dist/index.html, ${kilobytes} KB, ${documents.length} documents`);
