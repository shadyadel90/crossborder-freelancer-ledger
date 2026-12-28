/** The product as a person uses it: browser, server and database, with nothing replaced but the reader. */
import assert from "node:assert/strict";
import { after, before, test as run } from "node:test";
import { DISCLAIMER } from "@ledger/domain";
import { APP_NAME } from "@ledger/i18n";
import { FIRST, PASSWORD, addPage, go, openStage, sample, signUp } from "./stage.mjs";

let stage;
before(async () => { stage = await openStage("e2e"); });
after(() => stage.close());
const texts = (page, selector) => page.locator(selector).allTextContents();

/** A failed test says what every page showed. */
const test = (name, body) => run(name, async () => { try { await body(); } catch (e) { e.message += await stage.explain(); throw e; } });

test("a page goes from upload to a locked entry, and every screen agrees", async () => {
  const { page, errors } = await stage.visit();
  await signUp(page, { email: "eg@example.test", country: "EG" });
  assert.ok((await page.textContent(".notice")).includes(DISCLAIMER));
  assert.equal(await page.locator(".figure").count(), 0, "no sum is shown before there is income"); assert.ok(await page.locator("#first").isVisible());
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

test("an accountant is invited, asks about an entry, and cannot change it", async () => {
  const owner = await stage.visit(), books = await stage.visit({ locale: "ar-EG" });
  await signUp(owner.page, { email: "eg2@example.test", country: "EG" });
  const add = async (amount, rate) => {
    const p = owner.page; await go(p, "ledger", "#hand-open"); await p.click("#hand-open");
    await p.fill("#date-hand", "2026-11-02"); await p.fill("#amount-hand", amount); await p.selectOption("#direction-hand", "in"); await p.selectOption("#currency-hand", "USD"); await p.fill("#description-hand", "Retainer");
    await p.click("#ok-hand"); await p.fill("#rate-hand", rate); await p.fill("#source-hand", "Sample bank"); await p.click("#rt-hand");
  };
  await add("100", "50.1"); await owner.page.click("#k-hand"); await owner.page.waitForSelector(".entry");
  await add("200", "49.8"); await owner.page.fill("#reason-hand", "Paid out by another bank"); await owner.page.click("#rt-hand"); await owner.page.click("#k-hand"); await owner.page.waitForFunction(() => document.querySelectorAll(".entry").length === 2);
  await owner.page.locator(".entry summary").first().click(); assert.match(await owner.page.textContent(".entry details[open]"), /Paid out by another bank/);
  await go(owner.page, "account", "#invite"); await owner.page.click("#invite");
  const code = (await owner.page.textContent("#invitation-code")).trim(), p = books.page;
  await p.click('a[href="#sign-up"]'); await p.click('a[href="#join"]');
  await p.fill("#code", code); await p.fill("#name", "محاسب تجريبي"); await p.fill("#email", "books@example.test"); await p.fill("#password", PASSWORD); await p.click("#go");
  await p.click("#saved"); await p.waitForSelector(".board");
  await go(p, "documents", ".head"); assert.equal(await p.locator("#add").count(), 0);
  await go(p, "ledger", ".entry"); assert.equal(await p.locator("#hand-open, [data-act=fix]").count(), 0);
  await p.locator(".entry summary").first().click(); await p.locator("[data-act=ask]").first().click();
  await p.locator("[data-act=ask-send]").click(); await p.waitForSelector(".ask .bad");
  await p.keyboard.press("Tab"); await p.locator(".ask input").fill("Which invoice is this?"); await p.locator("[data-act=ask-send]").click(); await p.waitForSelector(".entry small.question");
  await go(owner.page, "overview", '.board a[href="#ledger"]'); await owner.page.click('.board a[href="#ledger"]'); await owner.page.waitForSelector(".entry small.question");
  assert.match(await owner.page.textContent(".entry details[open]"), /محاسب تجريبي[\s\S]*Which invoice is this\?/);
  await p.locator("[data-act=check]").first().click(); await p.waitForSelector(".entry small.checked");
  await go(owner.page, "account", ".people"); await owner.page.locator("[data-act=end-access]").click();
  // The button to invite is there before and after, so it says nothing. The person leaving the list does.
  await owner.page.waitForSelector("[data-act=end-access]", { state: "detached" });
  await p.click("#n-overview"); await p.waitForSelector("#go");
  assert.deepEqual([...owner.errors, ...books.errors], []);
});

test("an entry whose answer was lost is saved once, with the amount that was sent first", async () => {
  const { page, errors } = await stage.visit();
  await signUp(page, { email: "lost@example.test", country: "GB" });
  await go(page, "ledger", "#hand-open"); await page.click("#hand-open");
  await page.fill("#date-hand", "2026-05-06"); await page.fill("#amount-hand", "100"); await page.selectOption("#direction-hand", "in"); await page.fill("#description-hand", "Retainer");
  await page.click("#ok-hand");
  // The server gets the entry and saves it. The browser never hears back.
  await page.route("**/v1/entries", async (route) => { if (route.request().method() !== "POST") return route.continue(); await route.fetch(); await route.abort(); });
  await page.click("#k-hand"); await page.waitForSelector(".line .alert");
  await page.unroute("**/v1/entries");
  await page.click("[data-act=unconfirm]"); await page.fill("#amount-hand", "250"); await page.click("#ok-hand"); await page.click("#k-hand");
  await page.waitForFunction(() => /as you first sent it/.test(document.querySelector(".line .alert")?.textContent ?? ""));
  await page.click("[data-act=unconfirm]"); await page.fill("#amount-hand", "100"); await page.click("#ok-hand"); await page.click("#k-hand");
  await page.waitForSelector(".entry"); assert.equal(await page.locator(".entry").count(), 1);
  assert.match(await page.textContent(".entry"), /100\.00/);
  assert.deepEqual(errors, []);
});

test("an admin puts a person on hold and lets them back in, and support can only look", async () => {
  await stage.addStaff("ada@staff.test", "Ada Sample");
  const { page: person, errors } = await stage.visit(), a = await stage.visit({ path: "/admin" }), s = await stage.visit({ path: "/admin", locale: "ar-EG" });
  await signUp(person, { email: "held@example.test", country: "GB", name: "Held Person" });
  const signIn = async (p, email, password) => { await p.fill("#email", email); await p.fill("#password", password); await p.click("#go"); };
  const choose = async (p, given) => { await p.fill("#current", given); await p.fill("#fresh", PASSWORD); await p.click("#change"); await p.waitForSelector(".counts"); };
  await signIn(a.page, "ada@staff.test", FIRST); await choose(a.page, FIRST);
  await go(a.page, "people", "#search"); await a.page.fill("#search", "held@"); await a.page.click("#find");
  await a.page.waitForFunction(() => document.querySelectorAll(".rows-list li").length === 1);
  await a.page.click("[data-act=suspend]"); await a.page.waitForSelector("[data-act=restore]");
  await person.click("#n-ledger"); await person.waitForSelector("#go");
  await person.fill("#email", "held@example.test"); await person.fill("#password", PASSWORD); await person.click("#go"); await person.waitForFunction(() => /on hold/.test(document.querySelector(".card .alert")?.textContent ?? ""));
  await a.page.click("[data-act=restore]"); await a.page.waitForSelector("[data-act=suspend]"); await person.click("#go"); await person.waitForSelector(".entry, main .state, .board");
  await person.click("#n-account"); await person.click("#to-history"); await person.waitForSelector(".events"); assert.match(await person.textContent(".events"), new RegExp(`Put the account on hold[^]*${APP_NAME.en} support`));

  await go(a.page, "team", "#add"); await a.page.fill("#name", "Sam Sample"); await a.page.fill("#email", "sam@staff.test"); await a.page.click("#add");
  const first = (await a.page.textContent("#first-password")).trim();
  await signIn(s.page, "sam@staff.test", first); await choose(s.page, first);
  await go(s.page, "people", ".rows-list"); assert.equal(await s.page.locator("[data-act=suspend]").count(), 0);
  await go(a.page, "log", ".events"); assert.match(await a.page.textContent(".events"), /Put Held Person on hold/);
  assert.deepEqual([...errors, ...a.errors, ...s.errors], []);
});

test("the way back in, a new password, and closing the account", async () => {
  const email = "us@example.test", { page, errors } = await stage.visit();
  const code = await signUp(page, { email, country: "US" });
  await go(page, "account", "#out"); await page.click("#out"); await page.waitForSelector("#password");
  const signIn = async (password) => { await page.fill("#email", email); await page.fill("#password", password); await page.click("#go"); };
  await signIn("not the password"); await page.waitForSelector(".card .alert");
  assert.equal(await page.inputValue("#email"), email, "what was typed stays");
  await page.click("a[href=\"#recover\"]"); await page.waitForSelector("#code"); await page.fill("#email", email); await page.fill("#code", code.toLowerCase()); await page.fill("#password", "another pass phrase"); await page.click("#go");
  const next = (await page.textContent("#recovery-code")).trim(); assert.notEqual(next, code);
  await page.click("#saved"); await page.waitForSelector(".board");
  await go(page, "account", "#out");
  await page.fill("#current", "another pass phrase"); await page.fill("#fresh", PASSWORD); await page.click("#change");
  assert.notEqual((await page.textContent("#recovery-code")).trim(), next); await page.click("#saved"); await page.waitForSelector(".account .stamp");
  assert.equal(await page.inputValue("#fresh"), "");
  await page.fill("#leaving", PASSWORD); await page.click("#close"); await page.waitForSelector("#go");
  await signIn(PASSWORD); await page.waitForSelector(".card .alert");
  assert.deepEqual(errors, []);
});

test("without a connection nothing is lost, and nobody sees another person's page", async () => {
  const a = await stage.visit(), b = await stage.visit({ locale: "ar-EG" });
  await signUp(a.page, { email: "a@example.test", country: "GB" });
  await addPage(a.page, "d08-statement-gbp.pdf");
  await a.page.click("[data-act=edit-line]"); const field = a.page.locator(".f-description input").first(); await field.fill("My own words");
  await a.context.setOffline(true);
  await a.page.locator("[data-act=confirm]").first().click(); await a.page.waitForSelector(".line .alert, .state");
  await go(a.page, "ledger", ".state .alert");
  await a.context.setOffline(false); await a.page.waitForSelector("main .state:not([role=alert])");
  await go(a.page, "documents", ".docs"); await a.page.goBack(); await a.page.goBack(); await a.page.waitForSelector(".trace");
  assert.equal(await field.inputValue(), "My own words");

  assert.equal(await b.page.getAttribute("html", "dir"), "rtl");
  await signUp(b.page, { email: "b@example.test", country: "GB" });
  await b.page.goto(a.page.url()); await b.page.waitForSelector(".state .alert");
  assert.deepEqual([...a.errors, ...b.errors], []);
});
