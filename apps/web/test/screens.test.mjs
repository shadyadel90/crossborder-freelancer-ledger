/** Every screen, in both languages, on a computer and a phone, in light and dark: axe-core and our own measurements. */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, test } from "node:test";
import { measure } from "../../../packages/ui/test/measure.mjs";
import { addPage, openStage, signUp } from "./stage.mjs";
import { adminTour, helpTour, tour } from "./tour.mjs";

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
    await helpTour(visit, look(visit.page), { email: `${lang}-${size}@example.test` });
    assert.deepEqual([...new Set(found)], []); assert.deepEqual([...visit.errors, ...staff.errors], []);
  });
}

// WCAG 1.4.10. A window of 1280 pixels at 400 percent is 320 wide.
for (const lang of ["en", "ar"]) test(`nothing has to be scrolled sideways when the page is magnified four times, ${lang}`, async () => {
  const options = { viewport: { width: 320, height: 640 }, locale: lang === "ar" ? "ar-EG" : "en-GB" }, wide = [];
  const look = (page) => async (name) => { if (await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) wide.push(name); };
  const visit = await stage.visit(options); await tour(visit, look(visit.page), { email: `${lang}-zoom@example.test`, lang });
  await stage.addStaff(`${lang}-zoom@staff.test`, "Ada Sample");
  const staff = await stage.visit({ ...options, path: "/admin" }); await adminTour(staff, look(staff.page), { email: `${lang}-zoom@staff.test` }); await helpTour(visit, look(visit.page), { email: `${lang}-zoom@example.test` });
  assert.deepEqual(wide, []);
});

test("a line goes from the page to the ledger with the keyboard alone, and the focus can be seen", async () => {
  const { page } = await stage.visit();
  await signUp(page, { email: "keys@example.test", country: "GB" }); await addPage(page, "d08-statement-gbp.pdf");
  /** Tab until the wanted control has the focus, the way a person without a mouse gets there. */
  const reach = async (wanted) => {
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press("Tab");
      const at = await page.evaluate((w) => { const e = document.activeElement, s = getComputedStyle(e); return { there: e.matches(w), seen: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2, what: e.id || e.className || e.tagName }; }, wanted);
      if (at.what !== "BODY") assert.ok(at.seen, `no visible focus on ${at.what}`);
      if (at.there) return;
    }
    assert.fail(`${wanted} was never reached`);
  };
  await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
  await reach("[data-act=confirm]"); await page.keyboard.press("Enter"); await page.waitForSelector("[data-act=lock]");
  await reach("[data-act=lock]"); await page.keyboard.press("Enter"); await page.waitForSelector(".line .stamp");
  await reach("#n-ledger"); await page.keyboard.press("Enter"); await page.waitForSelector(".entry");
});
