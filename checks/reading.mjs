import { finishQaMfa } from "./mfa-auth.mjs";
// Executed only against an isolated database by the CI job.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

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
  await page.click('a[href="#panel-blog"]');
  await page.click('a[href="#columna"]');
  await page.fill(".headline", "Crónica de la costa");
  await page.fill("[name=genre]", "Ciudad");
  await page.fill(".subtitle", "Los caminos de vuelta");
  await page.fill(".tiptap", "El regreso al puerto.");
  await click("Edición, historial y publicación por entregas");
  await click("Notas editoriales");
  await page.fill("#excerpt", "regreso al puerto");
  await page.fill("#noteText", "Nota para revisar");
  await click("Añadir observación");
  await click("Resolver");
  await page
    .locator(".annotation")
    .getByText(/Resuelta/)
    .waitFor();
  console.log("Observación editorial resuelta");
  await page.keyboard.press("Escape");
  await open("/obra/demo6");
  await page.locator(".essay .prose").waitFor();
  await page.locator(".typeTools summary").click();
  await click("Columna estrecha");
  await page.locator(".prose.narrowReading").waitFor();
  await page.reload();
  await page.locator(".prose.narrowReading").waitFor();
  await open("/#biblioteca");
  await click("Historial de lectura");
  await page.locator('.readingList a[href="/obra/demo6#continuar"]').click();
  await page.locator(".essay .prose").waitFor();
  await page.evaluate(() => {
    const range = document.createRange();
    const node = document
      .createTreeWalker(document.querySelector(".prose"), 4)
      .nextNode();
    range.setStart(node, 0);
    range.setEnd(node, Math.min(23, node.length));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });
  await click("Subrayar y anotar");
  await page.fill("dialog [name=note]", "Mi propia nota");
  await click("Guardar subrayado");
  await page.locator(".privateMark").first().waitFor();
  await page.reload();
  await page.locator(".privateMark").first().waitFor();
  assert.equal(
    await page.locator(".privateMark").first().getAttribute("title"),
    "Mi propia nota",
  );
  await click("Guardar sin conexión");
  await click("Ver mis copias");
  await page.locator("#offlineList section a").first().waitFor();
  assert(await page.evaluate(() => !!navigator.serviceWorker.controller));
  assert(
    await page.evaluate(() => caches.match("/offline.html").then(Boolean)),
  );
  assert.match(
    await page.locator("#offlineList section a").first().getAttribute("href"),
    /demo6$/,
  );
  const pid = Number(process.env.BROWSER_SERVER_PID);
  process.kill(pid, "SIGTERM");
  // El service worker puede seguir recibiendo HTML mientras termina el cierre.
  const deadline = Date.now() + 15000;
  for (;;) {
    try {
      process.kill(pid, 0);
    } catch (err) {
      if (err.code === "ESRCH") break;
      throw err;
    }
    assert(
      Date.now() < deadline,
      "El servidor de pruebas no terminó tras SIGTERM",
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await context.setOffline(true);
  await open("/obra/demo6");
  console.log(
    "Documento sin red",
    await page.title(),
    await page
      .locator("body")
      .innerText()
      .then((s) => s.slice(0, 180)),
  );
  assert.match(await page.textContent("#offlineList article"), /municipalidad/);
  assert.deepEqual(errors, []);
  console.log("Subrayado privado persistente y lectura sin red verificados");
} finally {
  await browser.close();
}
