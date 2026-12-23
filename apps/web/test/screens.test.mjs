/** Every screen, in both languages, on a computer and a phone, in light and dark: axe-core and our own measurements. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";
import { measure } from "../../../packages/ui/test/measure.mjs";
import { openStage } from "./stage.mjs";
import { adminTour, tour } from "./tour.mjs";

const axe = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
let stage;
before(async () => { stage = await openStage("screens"); });
after(() => stage.close());

for (const lang of ["en", "ar"]) for (const [size, viewport] of [["computer", { width: 1360, height: 900 }], ["phone", { width: 390, height: 844 }]]) {
  test(`every screen passes, ${lang}, ${size}`, async () => {
    const visit = await stage.visit({ viewport, locale: lang === "ar" ? "ar-EG" : "en-GB", bypassCSP: true }), found = [];
    const look = (page) => async (name) => {
      for (const colorScheme of ["light", "dark"]) {
        await page.emulateMedia({ colorScheme }); await page.mouse.move(0, 0);
        found.push(...(await page.evaluate(measure)).map((x) => `${name} ${colorScheme}: ${x}`));
        if (!(await page.evaluate(() => "axe" in window))) await page.addScriptTag({ path: axe });
        const { violations } = await page.evaluate(() => window.axe.run(document, { resultTypes: ["violations"] }));
        found.push(...violations.flatMap((v) => v.nodes.slice(0, 2).map((n) => `${name} ${colorScheme}: axe ${v.id} ${n.target}`)));
      }
    };
    await tour(visit, look(visit.page), { email: `${lang}-${size}@example.test`, lang });
    await stage.addStaff(`${lang}-${size}@staff.test`, "Ada Sample");
    const staff = await stage.visit({ viewport, locale: lang === "ar" ? "ar-EG" : "en-GB", bypassCSP: true, path: "/admin" });
    await adminTour(staff, look(staff.page), { email: `${lang}-${size}@staff.test` });
    assert.deepEqual([...new Set(found)], []); assert.deepEqual([...visit.errors, ...staff.errors], []);
  });
}
