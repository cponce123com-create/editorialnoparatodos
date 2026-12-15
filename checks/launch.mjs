import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const { publicReview } = await import(pathToFileURL("checks/quality.mjs"));
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  await publicReview(browser);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const full = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/catalog")) full.push(r.url());
  });
  await page.goto("http://localhost:3000/catalogo");
  await page.locator("#q").waitFor();
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  }
  const checkWidths = async (section) => {
    for (const width of [320, 390, 768, 1366]) {
      await page.setViewportSize({ width, height: 844 });
      assert(
        await page.evaluate(() => document.body.scrollWidth <= innerWidth),
        section + " a " + width + " px",
      );
    }
  };
  await page.locator('[data-layout="list"]').click();
  await page.locator("#results.listView .card").first().waitFor();
  await checkWidths("Lista");
  await page.setViewportSize({ width: 320, height: 800 });
  await page.reload();
  await page.locator("#results.listView .card").first().waitFor();
  const drawer = page.locator(".filterDrawer");
  assert.equal(await drawer.evaluate((d) => d.open), false);
  await drawer.locator("summary").click();
  await page.selectOption("#genre", { index: 1 });
  await page.locator("#activeFilters").getByText("(1)").waitFor();
  await checkWidths("Filtros abiertos");
  await page.selectOption("#genre", "");
  await page.fill("#q", "Herbaroi");
  await page.locator("#results .card[href='/obra/demo1']").waitFor();
  await page.getByText("Coincidencia aproximada", { exact: true }).waitFor();
  assert.equal(await page.locator("#results .card").count(), 1);
  assert.deepEqual(full, []);
  await page.locator('[data-layout="grid"]').click();
  assert.equal(await page.locator("#results.listView").count(), 0);
  await page.goto("http://localhost:3000/");
  await page.locator(".hero .controls").waitFor();
  await checkWidths("Inicio");
  await page.setViewportSize({ width: 320, height: 800 });
  await page.getByRole("button", { name: "Menú", exact: true }).click();
  await page.locator(".mobileMenu a[href='/convocatorias']").waitFor();
  assert(
    await page
      .locator("dialog")
      .evaluate((d) => d.scrollWidth <= d.clientWidth),
  );
  await page.keyboard.press("Escape");
  await page.waitForFunction(
    () => document.activeElement === document.querySelector("header .mobile"),
  );
  const next = page.getByRole("button", { name: "Siguiente destacado" });
  await next.focus();
  await page.keyboard.press("Enter");
  assert(await next.evaluate((b) => b === document.activeElement));
  await page.goto("http://localhost:3000/obra/demo6");
  await page.locator(".readerSignature").waitFor();
  await page.locator(".typeTools summary").click();
  await checkWidths("Lectura con herramientas abiertas");
  await page.locator('[data-action="focusReading"]').click();
  assert.equal(await page.locator(".readerSignature").isVisible(), false);
  await checkWidths("Modo concentración");
  await page.keyboard.press("Escape");
  await page.locator(".readerSignature .byline").click();
  await page.locator(".profileTitle").waitFor();
  await checkWidths("Perfil");
  await page.fill("#profileQuery", "sin_resultados_12345");
  assert.equal(await page.locator("#posts .entry").count(), 0);
  await page.fill("#profileQuery", "");
  assert((await page.locator("#posts .entry").count()) > 0);
  await page.goto("http://localhost:3000/obra/demo0");
  const slider = page.locator(".rotate input");
  await slider.waitFor();
  for (const width of [320, 390, 768, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    await page.locator(".rotate button").first().click();
    assert.equal(await slider.inputValue(), "0");
    await page.locator(".rotate button").last().click();
    assert.equal(await slider.inputValue(), "90");
    await slider.press("End");
    await page.waitForFunction(() =>
      document
        .querySelector(".book")
        .style.transform.includes("rotateY(180deg)"),
    );
    assert.equal(await slider.getAttribute("aria-valuetext"), "Contraportada");
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  }
  await page.goto("http://localhost:3000/blog");
  const blogQuery = page.getByPlaceholder("Buscar en el blog");
  const firstPost = await page
    .locator("#entries .entry h2")
    .first()
    .innerText();
  await blogQuery.fill("sincoincidenciaszzzz");
  await page
    .locator("#entries")
    .getByText("No hay lecturas en esta selección.")
    .waitFor();
  await blogQuery.fill(firstPost);
  await page
    .locator("#entries")
    .getByText(firstPost, { exact: true })
    .first()
    .waitFor();
  await blogQuery.clear();
  await page.getByRole("button", { name: "Populares", exact: true }).click();
  await page.locator("#entries .entry").first().waitFor();
  const samples = [];
  for (let batch = 0; batch < 5; batch++) {
    const rows = await Promise.all(
      Array.from({ length: 5 }, async () => {
        const start = performance.now(),
          r = await fetch("http://localhost:3000/api/catalog");
        assert(r.ok);
        assert((await r.json()).works.length > 0);
        return performance.now() - start;
      }),
    );
    samples.push(...rows);
  }
  samples.sort((a, b) => a - b);
  const report = {
    requests: samples.length,
    concurrency: 5,
    p95: Math.round(samples[Math.floor(samples.length * 0.95)]),
    errors: 0,
  };
  console.log(JSON.stringify(report));
  assert(report.p95 < 5000);
  console.log("Controles de accesibilidad y carga local aprobados");
} finally {
  await browser.close();
}
