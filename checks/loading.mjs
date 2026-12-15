import { finishQaMfa } from "./mfa-auth.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const context = await browser.newContext(),
    page = await context.newPage();
  let release;
  const gate = new Promise((r) => (release = r));
  await page.route("**/api/catalog?ambito=inicio", async (route) => {
    await gate;
    await route.continue();
  });
  await page.goto("http://localhost:3000/", { waitUntil: "domcontentloaded" });
  await page.locator("#initialLoading").waitFor();
  assert.equal(await page.locator("main").isVisible(), false);
  assert.equal(await page.locator("footer").isVisible(), false);
  await page.getByText(/Seguimos conectando/).waitFor({ timeout: 10000 });
  release();
  await page.locator(".hero").waitFor();
  assert.equal(await page.locator("#initialLoading").count(), 0);
  const opener = page.locator(".actions button.pill");
  await opener.focus();
  await opener.click();
  await page.getByRole("button", { name: "Cerrar", exact: true }).click();
  await page.waitForFunction(
    () =>
      document.activeElement === document.querySelector(".actions button.pill"),
  );
  await opener.click();
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () =>
      document.activeElement === document.querySelector(".actions button.pill"),
  );
  await opener.click();
  await page.fill("[name=email]", process.env.SUPERADMIN_EMAIL);
  await page.fill("[name=password]", process.env.SUPERADMIN_PASSWORD);
  await page.click("dialog form button");
  await finishQaMfa(page);
  await page.locator(".commandDesk").waitFor();
  let adminReady;
  const adminGate = new Promise((r) => (adminReady = r));
  await page.route("**/api/control", async (route) => {
    await adminGate;
    await route.continue();
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator("#initialLoading").waitFor();
  assert.equal(await page.locator("main").isVisible(), false);
  adminReady();
  await page.locator(".commandDesk").waitFor();
  assert.equal(await page.locator("#initialLoading").count(), 0);
  const disabled = await browser.newContext({ javaScriptEnabled: false });
  const plain = await disabled.newPage();
  await plain.goto("http://localhost:3000/");
  assert(await plain.locator("main").isVisible());
  assert.equal(await plain.locator("#initialLoading").isVisible(), false);
  assert((await plain.locator('main a[href^="/obra/"]').count()) > 0);
  const failed = await context.newPage();
  await failed.route("**/api/catalog", (r) => r.abort());
  await failed.goto("http://localhost:3000/#panel");
  await failed.getByRole("link", { name: "Volver a intentar" }).waitFor();
  assert(await failed.locator("main").isVisible());
  assert.equal(await failed.locator("#initialLoading").count(), 0);
  console.log(
    "Carga inicial y panel sin destello, navegación sin JavaScript y recuperación ante fallo aprobadas",
  );
} finally {
  await browser.close();
}
