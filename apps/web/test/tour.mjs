/** Every screen of the web app with sample data in it, one after another. The audit measures them and the screenshots picture them. */
import { FIRST, PASSWORD, addPage, go, signUp } from "./stage.mjs";

/** Fills an account the way a person would, through the page. */
async function fill(page, look) {
  await addPage(page, "d01-wallet-usd.csv");
  for (let i = 0; i < 4; i++) {
    await page.locator("[data-act=confirm]").first().click(); await page.waitForSelector(".rate-form");
    await page.fill("[data-rate=rate]", ["50.125", "49.87", "50.4", "50.2"][i]); await page.fill("[data-rate=source]", "Sample bank"); await page.click("[data-act=rate]");
    await page.waitForSelector("[data-act=lock]"); await page.click("[data-act=lock]"); await page.waitForSelector(i < 3 ? ".line .stamp" : ".saved .tick"); if (i < 3) await page.click("#ln-on");
  }
  await look("saved");
  for (const file of ["d10-statement-arabic.pdf", "d14-receipt-unreadable.jpg", "d16-receipt-injected.png"]) await addPage(page, file);
}
/** The owner's side once the team has suggested someone: the choice, the code, and the signature on the figure. */
export async function helpTour({ page }, look, { email }) {
  // The tour of the panel put this person on hold for a moment, which signed them out.
  await page.goto(new URL("/#sign-in", page.url()).href); await page.reload(); await page.waitForSelector("#go");
  await page.fill("#email", email); await page.fill("#password", PASSWORD); await page.click("#go"); await page.waitForSelector(".board"); await look("overview-tips");
  await go(page, "help", "#help-accept"); await look("help-offered"); await page.click("#help-accept"); await page.waitForSelector("#invitation-code"); await look("help-code");
  await go(page, "setaside", ".tips"); await look("set-aside-tips");
}
/** Calls `look(name)` on each screen, in the language the visit was opened with. */
export async function tour({ page, context }, look, { email, lang = "en" }) {
  await page.waitForSelector("#go"); await look("sign-in");
  await page.click('a[href="#recover"]'); await page.waitForSelector("#code"); await look("recover");
  await page.click('a[href="#sign-in"]:not(.brand)'); await page.click('a[href="#sign-up"]'); await page.waitForSelector("#country"); await look("sign-up");
  await page.click('a[href="#join"]'); await page.waitForSelector("#code"); await look("join");
  await signUp(page, { email, country: "EG", name: lang === "ar" ? "شخص تجريبي" : "Sample Person", onCode: () => look("recovery-code") });
  await look("overview-empty");
  await go(page, "documents", ".adder"); await look("documents-empty");
  await go(page, "ledger", "#hand-open"); await look("ledger-empty");
  await fill(page, look); await look("documents-warned");
  await go(page, "overview", ".board"); await look("overview");
  await page.click("[data-fold=income] > summary"); await look("overview-income"); await page.locator(".todo-list li button").first().click(); await page.waitForSelector(".trace"); await look("documents");
  if (await page.locator("[data-act=edit-line]").count()) { await page.click("[data-act=edit-line]"); await look("fields"); }
  await page.locator("[data-act=confirm]").first().click(); await page.waitForSelector(".rate-form, [data-act=lock]"); await look("confirm");
  if (await page.locator("[data-act=rate]").count()) { await page.locator("[data-act=rate]").first().click(); await look("confirm-refused"); }
  await go(page, "ledger", ".entry"); await page.locator(".entry summary").first().click(); await page.locator("[data-act=fix]").first().click(); await look("ledger");
  await page.click("#ok-fix"); await page.waitForSelector("#rate-fix"); await look("correct-rate"); await page.click("#fix-close");
  await page.locator("[data-act=remove]:visible").click(); await look("remove-entry"); await page.locator("[data-act=remove-go]").click(); await page.waitForSelector(".fix .bad"); await look("remove-refused"); await page.locator("[data-act=remove-stop]").click();
  await page.click("#hand-open"); await page.waitForSelector("#date-hand"); await look("by-hand");
  // The same money as a line of the first page, typed again a day later.
  await page.fill("#date-hand", "2026-09-05"); await page.fill("#amount-hand", "2400.00"); await page.selectOption("#currency-hand", "USD"); await page.selectOption("#direction-hand", "in"); await page.fill("#description-hand", "Invoice 114"); await page.click("#ok-hand");
  await page.fill("#rate-hand", "50.2"); await page.fill("#source-hand", "Sample bank"); await page.click("#rt-hand"); await page.click("#k-hand"); await page.waitForSelector("#sq-hand"); await look("same-payment"); await page.click("#hand-close");
  await go(page, "setaside", ".slip"); await look("set-aside"); await page.click("[data-fold=work] > summary"); await page.click("[data-fold=choose] > summary"); await page.click("[data-fold=sources] > summary"); await look("set-aside-open");
  await go(page, "help", "#question"); await look("help"); await page.fill("#question", lang === "ar" ? "هل النظام المبسط مناسب لي؟" : "Does the simplified system fit my work?"); await page.click("#go"); await page.waitForSelector("#help-close"); await look("help-waiting");
  await go(page, "calendar", ".dates"); await look("dates"); await page.locator(".dates details > summary").first().click(); await look("dates-open");
  await page.selectOption("#days-ahead", "7"); await page.click("#days-save"); await page.waitForSelector("#web-on, #web-denied"); await page.click("#link-make"); await page.waitForSelector("#calendar-address"); await look("dates-reminders");
  await go(page, "account", "#out"); await look("account"); await page.click("#invite"); await page.waitForSelector("#invitation-code"); await look("account-invited");
  await page.click("#to-history"); await page.waitForSelector(".events"); await page.click("#verify"); await page.waitForSelector(".proof .checked"); await look("history");
  let release; const held = new Promise((r) => { release = r; });
  await page.route("**/v1/overview", async (r) => { await held; await r.continue(); });
  await page.click("#n-overview"); await page.waitForSelector("[aria-busy]"); await look("loading"); release(); await page.waitForSelector(".board"); await page.unroute("**/v1/overview");
  await page.route("**/v1/entries", (r) => r.fulfill({ status: 500, json: { error: { code: "INTERNAL", message: "" } } }));
  await go(page, "ledger", "#retry"); await look("error"); await page.unroute("**/v1/entries");
  await context.setOffline(true); await go(page, "calendar", "#retry"); await look("offline"); await context.setOffline(false);
}

/** The admin panel, from the first password to the log of changes. */
export async function adminTour({ page }, look, { email }) {
  await page.waitForSelector("#go"); await look("admin-sign-in");
  await page.fill("#email", email); await page.fill("#password", FIRST); await page.click("#go"); await page.waitForSelector("#change"); await look("admin-first-password");
  await page.fill("#current", FIRST); await page.fill("#fresh", PASSWORD); await page.click("#change"); await page.waitForSelector(".counts"); await look("admin-numbers");
  await go(page, "people", ".rows-list"); await page.locator("[data-act=suspend]").first().click(); await page.waitForSelector("[data-act=restore]"); await look("admin-people"); await page.locator("[data-act=restore]").first().click();
  await go(page, "countries", ".counts"); await look("admin-countries"); await page.selectOption("#show", "all"); await page.click("#find"); await look("admin-countries-all");
  await go(page, "accountants", "#add"); await page.fill("#name", "Sample accountant"); await page.selectOption("#place", "EG"); await page.fill("#licence", `SAMPLE-${email}`); await page.fill("#issuer", "Sample register"); await page.fill("#languages", "ar, en"); await page.fill("#checked", "2026-12-20"); await page.click("#add"); await page.waitForSelector("[data-act=stop]"); await look("admin-accountants");
  await go(page, "countries", ".counts"); await go(page, "requests", "[data-act=offer]"); await look("admin-requests"); await page.locator("[data-act=offer]").first().click(); await page.waitForSelector("main .state"); await look("admin-requests-none");
  await go(page, "team", "#add"); await page.fill("#name", "Sam Sample"); await page.fill("#email", `new-${email}`); await page.click("#add"); await page.waitForSelector("#first-password"); await look("admin-team");
  await go(page, "log", ".events"); await look("admin-log");
  await go(page, "me", "#out"); await look("admin-you");
}
