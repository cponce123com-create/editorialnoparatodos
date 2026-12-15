import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";
const base = "http://localhost:3000";
const reference = new URL("./visual-reference.json", import.meta.url);
const updating = process.env.UPDATE_VISUALS === "yes" && !process.env.CI;
const samples = JSON.parse(await readFile(reference, "utf8"));
const tags = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22aa",
  "best-practice",
];
const wired = new WeakSet();

export async function audit(page, name) {
  if (!wired.has(page)) {
    await page.route("**/qa-axe.js", (route) =>
      route.fulfill({
        path: process.env.AXE_PATH,
        contentType: "application/javascript",
      }),
    );
    wired.add(page);
  }
  if (!(await page.evaluate(() => !!window.axe)))
    await page.addScriptTag({ url: base + "/qa-axe.js" });
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  if (!["night", "sepia"].includes(name)) await page.mouse.move(0, 0);
  const report = await page.evaluate(async (tags) => {
    const result = await axe.run(document, {
      runOnly: { type: "tag", values: tags },
    });
    return {
      width: document.documentElement.scrollWidth,
      passes: result.passes.length,
      incomplete: result.incomplete.map((x) => x.id),
      violations: result.violations.map((rule) => [
        rule.id,
        rule.nodes.map((n) => [n.target, n.failureSummary]),
      ]),
    };
  }, tags);
  const width = page.viewportSize().width;
  console.log(
    "axe",
    name,
    width,
    report.passes,
    "reglas aprobadas. Revisión manual:",
    report.incomplete.join(", ") || "ninguna",
  );
  assert(report.passes > 0);
  assert(report.width <= width, name + " desborda a " + width + " px");
  assert.deepEqual(
    report.violations,
    [],
    name +
      " a " +
      width +
      " px " +
      JSON.stringify(report.violations).slice(0, 1300),
  );
}

// Se compara la distribución de color en 96 regiones y la geometría del
// componente. Así se toleran ligeras variaciones de tipografía entre sistemas.
export async function visual(page, name, selector) {
  const target = page.locator(selector).first();
  await target.waitFor();
  await target.scrollIntoViewIfNeeded();
  await target.evaluate(async (el) => {
    await Promise.all(
      [...el.querySelectorAll("img")].map(async (img) => {
        img.loading = "eager";
        await img.decode();
      }),
    );
    await document.fonts.ready;
  });
  const { width, height } = await target.boundingBox();
  const key = name + "-" + page.viewportSize().width;
  const image = await target.screenshot({
    animations: "disabled",
    caret: "hide",
  });
  const rgb = await sharp(image)
    .resize(12, 8, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer();
  if (updating) {
    samples[key] = {
      width: Math.round(width),
      height: Math.round(height),
      rgb: rgb.toString("base64"),
    };
    await writeFile(
      reference,
      JSON.stringify(
        Object.fromEntries(Object.entries(samples).sort()),
        null,
        2,
      ) + "\n",
    );
    return;
  }
  const expected = samples[key];
  assert(expected, "Falta referencia visual para " + key);
  const prior = Buffer.from(expected.rgb, "base64");
  assert.equal(rgb.length, prior.length);
  const delta =
    rgb.reduce((n, x, i) => n + Math.abs(x - prior[i]), 0) / rgb.length;
  console.log(
    "Visual",
    key,
    Math.round(width),
    Math.round(height),
    "diferencia media",
    delta.toFixed(2),
  );
  assert(
    Math.abs(width - expected.width) <= Math.max(8, expected.width * 0.09),
    key + " cambió de ancho",
  );
  assert(
    Math.abs(height - expected.height) <= Math.max(10, expected.height * 0.16),
    key + " cambió de alto",
  );
  assert(delta <= 14, key + " cambió de aspecto");
}

export async function publicReview(browser) {
  const page = await browser.newPage({
    reducedMotion: "reduce",
    viewport: { width: 390, height: 844 },
  });
  try {
    for (const [route, ready, name, clip] of [
      ["/", ".hero", "inicio", "header"],
      ["/catalogo", "#q", "catálogo", ".discover"],
      ["/blog", ".entry", "blog", ".entry:has(.entryLink[href='/obra/demo6'])"],
      ["/autores", ".voices", "autores"],
      ["/obra/demo0", ".book", "libro", ".stage"],
      ["/obra/demo6", ".readingBar", "lector", ".readingBar"],
      ["/editorial", "main h1", "editorial"],
      ["/publicar", "main h1", "publicar"],
      ["/herramientas", "main h1", "herramientas"],
      ["/convocatorias", "main h1", "convocatorias"],
      ["/privacidad", "main h1", "privacidad"],
      ["/terminos", "main h1", "términos"],
      ["/cookies", "main h1", "cookies"],
      ["/offline.html", "main h1", "sin conexión"],
    ]) {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(base + route);
      await page.locator(ready).first().waitFor();
      if (route === "/") {
        await page.keyboard.press("Tab");
        assert(
          await page
            .locator(".skipLink")
            .evaluate((el) => el === document.activeElement),
        );
        await page.keyboard.press("Enter");
        assert(
          await page
            .locator("main")
            .evaluate((el) => el === document.activeElement),
        );
        assert.equal(await page.locator(".railToggle:visible").count(), 0);
        const menu = page.locator("header .mobile");
        await menu.focus();
        await page.keyboard.press("Enter");
        await page.getByRole("dialog", { name: "Menú móvil" }).waitFor();
        await audit(page, "menú");
        await page.keyboard.press("Escape");
        await page.waitForFunction(
          () =>
            document.activeElement === document.querySelector("header .mobile"),
        );
        await page.locator(".actions button.pill").click();
        await page.getByRole("dialog", { name: "Acceder" }).waitFor();
        await audit(page, "acceso");
        await page.keyboard.press("Escape");
      }
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        await audit(page, name);
        if (clip) await visual(page, name, clip);
      }
      if (route === "/obra/demo6") {
        await page.locator(".typeTools summary").click();
        for (const theme of ["sepia", "night"]) {
          await page
            .locator(".typeTools button")
            .filter({ hasText: "Fondo" })
            .click();
          await page.locator("section." + theme).waitFor();
          await audit(page, theme);
        }
        await page.locator(".readerSignature .byline").click();
        await page.locator(".profileTitle").waitFor();
        for (const width of [390, 1280]) {
          await page.setViewportSize({ width, height: 844 });
          await audit(page, "perfil");
          await visual(page, "perfil", ".writer .banner");
        }
      }
    }
  } finally {
    await page.close();
  }
}
