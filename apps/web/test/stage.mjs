/** The real server on a database and a folder of its own, and a browser in front of it. Run npm run web:build first. */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MockProvider } from "@ledger/ai";
import { createTestDatabase } from "@ledger/db";
import chromium from "@sparticuz/chromium";
import { chromium as playwright } from "playwright-core";
import { buildServer } from "../../api/src/server.ts";
import { hashPassword } from "../../api/src/password.ts";
import { siteRoutes } from "../../api/src/site.ts";

export const PASSWORD = "synthetic pass phrase";
export const FIRST = "AAAAA-BBBBB-CCCCC-DDDDD";
export const sample = (name) => new URL(`../../../evals/fixtures/${name}`, import.meta.url).pathname;

export async function openStage(label, now = () => new Date("2026-12-23T12:00:00Z"), { demo = false } = {}) {
  const db = await createTestDatabase(label), storageDir = await mkdtemp(join(tmpdir(), "ledger-e2e-"));
  const server = buildServer({ app: db.app, extractor: db.extractor, admin: db.admin, providers: [new MockProvider()], storageDir, now });
  await siteRoutes(server, { web: new URL("../dist/", import.meta.url), ...(demo ? { demo: new URL("../../demo/dist/", import.meta.url) } : {}) });
  const url = await server.listen({ port: 0, host: "127.0.0.1" });
  const browser = await playwright.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
  const pages = [];
  return {
    db, server, url, storageDir,
    /** What each open page shows and what the server last told it. A test that fails on another machine says it all in its message. */
    async explain() {
      const said = await Promise.all(pages.splice(0).filter((p) => !p.isClosed()).map(async (p) => `\n${p.url()}\n  ${(await p.innerText("#app").catch(() => "")).replace(/\s+/g, " ").slice(0, 400)}\n  ${p.trail.slice(-8).join(" | ")}`));
      return said.join("");
    },
    /** A fresh person's browser. Anything the page logs as an error, or a policy it breaks, ends up in `errors`. */
    async visit({ path = "/", ...options } = {}) {
      const context = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale: "en-GB", reducedMotion: "reduce", ...options });
      const page = await context.newPage(), errors = [];
      page.setDefaultTimeout(10_000);
      const trail = []; // what the server answered, so that a failed run on another machine explains itself
      page.on("requestfailed", (r) => trail.push(`${r.method()} ${r.url()} ${r.failure()?.errorText}`));
      page.on("response", (r) => { if (r.url().includes("/v1/")) trail.push(`${r.request().method()} ${r.url().split("/v1/")[1]} ${r.status()}`); });
      page.trail = trail; pages.push(page);
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
      await page.goto(new URL(path, url).href);
      return { page, context, errors };
    },
    /** Someone on the team who has not chosen a password yet. */
    async addStaff(email, name, role = "admin") { await db.owner.query("SELECT app.staff_add($1, $2, $3, $4)", [email, name, role, await hashPassword(FIRST)]); },
    async close() { await browser.close(); await server.close(); await db.close(); await rm(storageDir, { recursive: true, force: true }); },
  };
}
/** Opens an account and leaves the person on the overview. Gives back the recovery code. */
export async function signUp(page, { email, country, name = "Sample Person", onCode = () => {} }) {
  if (!(await page.locator("#country").count())) { const from = page.locator('a[href="#sign-up"]'); if (!(await from.count())) await page.click('a[href="#sign-in"]:not(.brand)'); await from.click(); }
  await page.fill("#name", name); await page.fill("#email", email); await page.fill("#password", PASSWORD); await page.selectOption("#country", country);
  await page.click("#go");
  const code = (await page.textContent("#recovery-code")).trim();
  await onCode(); await page.click("#saved"); await page.waitForSelector(".board");
  return code;
}
export async function addPage(page, file) {
  await go(page, "documents", "#add");
  await page.setInputFiles("#file", sample(file));
  await page.waitForFunction((name) => document.querySelector(".trace") && document.querySelector(".paper figcaption")?.textContent === name, file)
    .catch(async () => { throw new Error(`${file} did not open. At ${page.url()}: ${(await page.textContent("main")).replace(/\s+/g, " ").slice(150, 600)}\n${page.trail.slice(-12).join("\n")}`); });
}
/** The bar and Home have a way to most screens. The rest open by address, as a bookmark would. */
export const go = async (page, view, ready) => { const way = page.locator(`#n-${view}`); if (await way.count()) await way.click(); else await page.evaluate((v) => { location.hash = v; }, view); await page.waitForSelector(ready); };
/** An entry typed by hand, up to the button that checks it. */
export const byHand = async (page, amount) => {
  await go(page, "ledger", "#hand-open"); await page.click("#hand-open");
  await page.fill("#date-hand", "2026-05-06"); await page.fill("#amount-hand", amount); await page.selectOption("#direction-hand", "in"); await page.fill("#description-hand", "Retainer");
};
