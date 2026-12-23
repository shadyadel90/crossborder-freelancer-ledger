/** Pictures of the running web app for the README and the design notes. node apps/web/design/screenshots.mjs [folder] */
import { mkdir } from "node:fs/promises";
import { openStage } from "../test/stage.mjs";
import { tour } from "../test/tour.mjs";

const out = process.argv[2] ?? new URL("../../../docs/design/screenshots", import.meta.url).pathname;
await mkdir(out, { recursive: true });
const stage = await openStage("shots");
try {
  for (const lang of ["en", "ar"]) for (const [size, viewport] of [["desktop", { width: 1360, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
    const visit = await stage.visit({ viewport, locale: lang === "ar" ? "ar-EG" : "en-GB" });
    await tour(visit, (name) => visit.page.screenshot({ path: `${out}/web-${name}-${size}-${lang}.png`, fullPage: true }), { email: `${lang}-${size}@example.test`, lang });
  }
} finally { await stage.close(); }
