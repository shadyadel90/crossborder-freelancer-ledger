/** The product as a person uses it: browser, server and database, with nothing replaced but the reader. */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { DISCLAIMER } from "@ledger/domain";
import { PASSWORD, addPage, go, openStage, sample, signUp } from "./stage.mjs";

let stage;
before(async () => { stage = await openStage("e2e"); });
after(() => stage.close());
const texts = (page, selector) => page.locator(selector).allTextContents();

test("a page goes from upload to a locked entry, and every screen agrees", async () => {
  const { page, errors } = await stage.visit();
  await signUp(page, { email: "eg@example.test", country: "EG" });
  assert.ok((await page.textContent(".notice")).includes(DISCLAIMER));
  assert.equal((await texts(page, ".figure"))[0].replace(/[^\d.]/g, ""), "0.00");
  await addPage(page, "d09-payout-usd.pdf");
  assert.ok(await page.locator(".paper img").evaluate((i) => i.decode().then(() => i.naturalWidth > 100)), "the page itself is shown");
  assert.match(await page.textContent(".steps"), /offline-mock/);

  await page.locator("[data-act=confirm]").first().click();
  await page.waitForSelector(".rate-form");
  await page.locator("[data-act=rate]").click();
  await page.waitForSelector('[data-rate=rate][aria-invalid="true"]');
  await page.fill("[data-rate=rate]", "50.125");
  await page.locator("[data-act=rate]").click();
  await page.waitForSelector('[data-rate=source][aria-invalid="true"]');
  await page.fill("[data-rate=source]", "Sample bank");
  await page.locator("[data-act=rate]").click();
  await page.waitForSelector("[data-act=lock]");
  const home = (await page.textContent(".lands strong")).trim();
  await go(page, "ledger", ".head"); await page.waitForSelector("main .state");
  assert.equal(await page.locator(".entry").count(), 0, "a confirmed line is not in the ledger until it is locked");
  await page.goBack(); await page.waitForSelector("[data-act=lock]");
  await page.locator("[data-act=lock]").first().click(); await page.waitForSelector(".line .stamp");

  await go(page, "ledger", ".entry");
  assert.equal((await texts(page, ".entry .home"))[0].trim(), home);
  await page.locator(".entry summary").first().click();
  assert.match(await page.textContent(".trail"), /Sample bank[\s\S]*Sample Person/);
  await go(page, "overview", ".board");
  assert.notEqual((await texts(page, ".figure"))[0].replace(/[^\d.]/g, ""), "0.00");
  assert.ok((await page.textContent(".rates")).includes(home));
  await go(page, "setaside", ".slip"); await go(page, "calendar", ".dates"); assert.ok(await page.locator(".dates > li").count());
  await page.reload(); await page.waitForSelector(".dates");
  assert.deepEqual(errors, []);
});

test("an entry by hand, its correction, and the CSV", async () => {
  const { page, errors } = await stage.visit();
  await signUp(page, { email: "gb@example.test", country: "GB" });
  await go(page, "ledger", "#hand-open"); await page.click("#hand-open");
  await page.fill("#date-hand", "2026-05-06"); await page.fill("#amount-hand", "١٢٥٠٫٥٠"); await page.selectOption("#direction-hand", "in"); await page.fill("#description-hand", "=SUM(A1) <b>invoice</b>");
  await page.click("#ok-hand"); await page.click("#k-hand"); await page.waitForSelector(".entry");
  assert.match(await page.textContent(".entry .desc"), /=SUM\(A1\) <b>invoice<\/b>/);
  await page.locator(".entry summary").click(); await page.locator("[data-act=fix]").click(); await page.keyboard.type("12.345");
  await page.locator("[data-act=save-fix]").click(); await page.waitForSelector(".fix .bad");
  await page.locator(".fix input").fill("1300"); await page.locator("[data-act=save-fix]").click(); await page.waitForSelector(".entry.old");
  assert.equal(await page.locator(".entry").count(), 2);
  const [file] = await Promise.all([page.waitForEvent("download"), page.click("#csv-link")]);
  const csv = (await (await file.createReadStream()).toArray()).join("");
  assert.match(csv, /'=SUM/, "a formula is saved as text");
  assert.deepEqual(errors, []);
});

test("an order hidden in a page is shown and not followed, and a renamed program is refused", async () => {
  const { page, errors } = await stage.visit();
  await signUp(page, { email: "gb2@example.test", country: "GB" });
  await addPage(page, "d11-injected-statement.pdf");
  assert.ok(await page.locator(".fields .alert").count()); assert.ok(await page.locator(".rawtext .flag").count());
  await page.setInputFiles("#file", { name: "invoice.pdf", mimeType: "application/pdf", buffer: Buffer.from("MZ\x90\x00 not a page") });
  await page.waitForSelector(".adder .alert");
  await page.setInputFiles("#file", sample("d11-injected-statement.pdf")); await page.waitForSelector(".trace");
  assert.equal(await page.locator(".files .file").count(), 1, "the same page twice is one page");
  assert.deepEqual(errors, []);
});

test("the way back in, a new password, and closing the account", async () => {
  const email = "us@example.test", { page, errors } = await stage.visit();
  const code = await signUp(page, { email, country: "US" });
  await go(page, "account", "#out"); await page.click("#out"); await page.waitForSelector("#password");
  const signIn = async (password) => { await page.fill("#email", email); await page.fill("#password", password); await page.click("#go"); };
  await signIn("not the password"); await page.waitForSelector(".card .alert");
  assert.equal(await page.inputValue("#email"), email, "what was typed stays");
  await page.click('a[href="#recover"]'); await page.fill("#email", email); await page.fill("#code", code.toLowerCase()); await page.fill("#password", "another pass phrase"); await page.click("#go");
  const next = (await page.textContent("#recovery-code")).trim(); assert.notEqual(next, code);
  await page.click("#saved"); await page.waitForSelector(".board");
  await go(page, "account", "#out");
  await page.fill("#current", "another pass phrase"); await page.fill("#fresh", PASSWORD); await page.click("#change"); await page.waitForSelector(".account .stamp");
  assert.equal(await page.inputValue("#fresh"), "");
  await page.fill("#leaving", PASSWORD); await page.click("#close"); await page.waitForSelector("#go");
  await signIn(PASSWORD); await page.waitForSelector(".card .alert");
  assert.deepEqual(errors, []);
});

test("without a connection nothing is lost, and nobody sees another person's page", async () => {
  const a = await stage.visit(), b = await stage.visit({ locale: "ar-EG" });
  await signUp(a.page, { email: "a@example.test", country: "GB" });
  await addPage(a.page, "d08-statement-gbp.pdf");
  const field = a.page.locator(".f-description input").first(); await field.fill("My own words");
  await a.context.setOffline(true);
  await a.page.locator("[data-act=confirm]").first().click(); await a.page.waitForSelector(".line .alert, .state");
  await go(a.page, "ledger", ".state .alert");
  await a.context.setOffline(false); await a.page.waitForSelector("main .state:not([role=alert])");
  await a.page.click("#n-documents"); await a.page.goBack(); await a.page.goBack(); await a.page.waitForSelector(".trace");
  assert.equal(await field.inputValue(), "My own words");

  assert.equal(await b.page.getAttribute("html", "dir"), "rtl");
  await signUp(b.page, { email: "b@example.test", country: "GB" });
  await b.page.goto(a.page.url()); await b.page.waitForSelector(".state .alert");
  assert.deepEqual([...a.errors, ...b.errors], []);
});
