/** Used while building a page, never inside one. */
import { readFile } from "node:fs/promises";

const root = new URL("../../../", import.meta.url);
const ICONS = ["files", "piggy-bank", "house", "chevron-down", "book-open", "calendar", "list-checks", "file-text", "image", "sheet", "chevron-right", "arrow-left", "check", "lock", "triangle-alert", "x", "circle-dashed", "external-link", "arrow-right", "layout-dashboard"];
export async function readIcons(more: readonly string[] = []): Promise<Record<string, string>> {
  return Object.fromEntries(await Promise.all([...ICONS, ...more].map(async (name) => {
    const svg = await readFile(new URL(`node_modules/lucide-static/icons/${name}.svg`, root), "utf8");
    return [name, svg.replace(/<!--[\s\S]*?-->/g, "").replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "").replace(/\s+/g, " ").trim()];
  })));
}

const LATIN = "U+0000-00FF,U+2000-206F,U+20AC,U+2212,U+2215", ARABIC = "U+0600-06FF,U+0750-077F,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE80-FEFC";
export interface Font { readonly file: string; readonly bytes: Buffer; css(url: string): string }
export async function readFonts(): Promise<Font[]> {
  const font = async (family: string, subset: string, weight: number): Promise<Font> => {
    const file = `${family}-${subset}-${weight}-normal.woff2`, arabic = subset === "arabic";
    return { file, bytes: await readFile(new URL(`node_modules/@fontsource/${family}/files/${file}`, root)),
      css: (url) => `@font-face{font-family:"${arabic ? "Plex Arabic" : "Plex"}";font-weight:${weight};font-display:swap;unicode-range:${arabic ? ARABIC : LATIN};src:url(${url}) format("woff2")}` };
  };
  return Promise.all([400, 500].flatMap((w) => [font("ibm-plex-sans", "latin", w), font("ibm-plex-sans-arabic", "arabic", w)]));
}
export const readStyles = () => readFile(new URL("styles.css", import.meta.url), "utf8");
