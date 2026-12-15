import { pathToFileURL } from "node:url";
import { finishQaMfa } from "./mfa-auth.mjs";
// Executed only against an isolated database by the CI job.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const { audit, visual } = await import(pathToFileURL("checks/quality.mjs"));
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.setDefaultTimeout(15000);
  const open = (path) => page.goto("http://localhost:3000" + path);
  const click = (name) => page.getByText(name, { exact: true }).first().click();
  await open("/revista");
  await page.locator(".entry").first().waitFor();
  await page.click(".actions button.pill");
  await page.fill("[name=email]", process.env.SUPERADMIN_EMAIL);
  await page.fill("[name=password]", process.env.SUPERADMIN_PASSWORD);
  await page.click("dialog form button");
  await finishQaMfa(page);
  await page.locator("dialog").waitFor({ state: "hidden" });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await audit(page, "panel");
    await visual(page, "panel", ".commandDesk");
  }
  await open("/#biblioteca");
  await page.locator(".shelf").waitFor();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await audit(page, "biblioteca");
  }
  await open("/#panel");
  await page.locator(".commandDesk").waitFor();
  page.on("dialog", (dialog) => dialog.accept());
  assert.equal(
    await page.locator(".workspaceTabs [aria-current]").getAttribute("href"),
    "#panel",
  );
  await page.selectOption('[data-change-action="activityRange"]', "7");
  assert.equal(await page.locator(".activityPlot div").count(), 7);
  assert.equal(await page.locator(".activityBox tbody tr").count(), 7);
  await page.locator('[data-target="myWorks"]').click();
  await page.selectOption("#workOrder", "title");
  await page.check("#selectWorks");
  const picked = await page.locator(".workChoice:checked").count();
  assert(picked > 0 && picked <= 20);
  const csv = page.waitForEvent("download");
  await page.click('[data-action="exportWorks"]');
  assert.equal((await csv).suggestedFilename(), "obras-seleccionadas.csv");
  await page.fill("#workQuery", "__sin_resultados__");
  assert.match(
    await page.locator("#selectionCount").textContent(),
    /fuera de esta página/,
  );
  await page.click('[data-action="clearWorks"]');
  assert.equal(await page.locator(".workChoice:checked").count(), 0);
  assert.match(await page.locator("#workCount").textContent(), /^0 de /);
  assert.equal(await page.locator("[data-work-state]:visible").count(), 0);
  await page.fill("#workQuery", "");
  assert(
    (await page.locator("[data-work-state]:visible .stateTag").count()) > 0,
  );
  await click("Editar portada");
  await page.fill('[name="heading"]', "Libros de la semana");
  await page.selectOption('[name="palette"]', "bosque");
  await page.selectOption('[name="count"]', "3");
  await page.uncheck('[name="rail"]');
  assert.equal(await page.locator("#frontPreview .card").count(), 3);
  await click("Publicar portada");
  await page.locator("main > .hero.tone-bosque").waitFor();
  assert.equal(await page.locator(".rail").count(), 0);
  await open("/#ventas");
  await click("Acuerdos de regalías");
  await page.selectOption('[name="work"]', "demo0");
  await page.fill('[name="rate"]', "35");
  await click("Guardar acuerdo");
  await page.getByText(/Acuerdo guardado/).waitFor();
  await page.evaluate(() => api("buy/demo0", {}));
  await click("Consultar");
  await click("Pagado");
  await page.fill("dialog input[name=reference]", "PRUEBA-1");
  await click("Confirmar registro");
  await click("Entregado");
  await click("Confirmar registro");
  await click("Liquidar");
  assert.equal(await page.inputValue("dialog input[name=amount]"), "6.97");
  await click("Confirmar registro");
  await page.getByText(/Liquidado · S/).waitFor();
  const download = page.waitForEvent("download");
  await click("Constancia PDF");
  assert((await download).suggestedFilename().endsWith(".pdf"));
  await click("Historial del pedido");
  await page.getByText(/Entrega confirmada ·/).waitFor();
  const csvSales = page.waitForEvent("download");
  await click("Exportar selección CSV");
  assert.equal((await csvSales).suggestedFilename(), "ventas.csv");
  for (const route of ["panel", "ventas", "portada", "lanzamiento"]) {
    await page.setViewportSize({ width: 390, height: 850 });
    await open("/#" + route);
    await page
      .locator(
        {
          lanzamiento: "#launchSummary",
          panel: ".commandDesk",
          ventas: "#ledger",
          portada: "#frontPreview",
        }[route],
      )
      .waitFor();
    await page.waitForTimeout(650);
    if (route === "lanzamiento") {
      await click("Consultar consumo");
      await page
        .locator("#resourceReport")
        .getByText(/Base PostgreSQL/)
        .waitFor();
      await audit(page, "lanzamiento");
    }
    if (route === "panel") {
      await page.click(".deskMore");
      assert(await page.locator("#deskLinks").isVisible());
      await page.click(".deskMore");
      assert(!(await page.locator("#deskLinks").isVisible()));
    }
    if (process.env.QA_CAPTURE)
      await page.screenshot({ path: "/tmp/G" + route + ".png" });
    assert(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      route,
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    "Panel móvil, portada, cobro, entrega, liquidación y constancia verificados",
  );
} finally {
  await browser.close();
}
