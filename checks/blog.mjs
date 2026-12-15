import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { finishQaMfa } from "./mfa-auth.mjs";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const { audit, visual } = await import(pathToFileURL("checks/quality.mjs"));
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const open = (path) => page.goto("http://localhost:3000" + path);
  await open("/blog");
  await page.locator(".entry").first().waitFor();
  const voices = page.locator(".voiceRow");
  assert((await voices.count()) > 0);
  for (const width of [320, 390, 860, 1024, 1600]) {
    await page.setViewportSize({ width, height: 844 });
    assert(
      await page
        .locator(".pick i")
        .evaluateAll(
          (numbers) =>
            numbers.length > 0 &&
            numbers.every(
              (n) =>
                n.offsetHeight < 2 * parseFloat(getComputedStyle(n).fontSize),
            ),
        ),
      "Numeración en una línea",
    );
    const aligned = await voices.evaluateAll((rows) =>
      rows.every((row) => {
        const bounds = row.getBoundingClientRect();
        const face = row.querySelector(".face").getBoundingClientRect();
        const name = row.querySelector(".byline").getBoundingClientRect();
        const button = row.querySelector(".follow").getBoundingClientRect();
        return (
          face.top >= bounds.top &&
          face.bottom <= bounds.bottom &&
          name.right <= button.left &&
          button.right <= bounds.right + 1 &&
          row.scrollWidth <= row.clientWidth + 1
        );
      }),
    );
    assert(aligned, "Separación entre firma y botón a " + width + " px");
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click(".actions button.pill");
  await page.fill("[name=email]", process.env.SUPERADMIN_EMAIL);
  await page.fill("[name=password]", process.env.SUPERADMIN_PASSWORD);
  await page.click("dialog form button");
  await finishQaMfa(page);
  await page.click('a[href="#panel-blog"]');
  await page.click('a[href="#columna"]');
  await page.locator(".formatbar button").first().waitFor();
  await page
    .locator(".blockIndex option")
    .first()
    .waitFor({ state: "attached" });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await audit(page, "editor");
    await visual(page, "editor", ".writingDesk");
  }
  const title = "Panfleto de prueba en navegador";
  await page.fill(".headline", title);
  await page.fill(".subtitle", "Una bajada para probar el blog");
  await page.fill("[name=genre]", "Ciudad");
  await page.selectOption("[name=kind]", "Panfleto");
  await page.selectOption("[name=signature]", "pen");
  await page.fill("[name=penName]", "Voz del puerto");
  const text = page.locator(".tiptap");
  await text.fill("Primer párrafo con enlace.");
  await text.press("Enter");
  await text.pressSequentially("Segundo párrafo.");
  assert.equal(await text.locator("p").count(), 2);
  await page
    .locator(".blockIndex option")
    .nth(1)
    .waitFor({ state: "attached" });
  await page.selectOption(".blockIndex", "1");
  await page.getByRole("button", { name: "Subir bloque", exact: true }).click();
  assert.equal(
    await text.locator("p").first().textContent(),
    "Segundo párrafo.",
  );
  await page.getByRole("button", { name: "Bajar bloque", exact: true }).click();
  assert.equal(
    await text.locator("p").first().textContent(),
    "Primer párrafo con enlace.",
  );
  await page.click(".duplicateBlock");
  assert.equal(await text.locator("p").count(), 3);
  await page.locator('.formatbar [aria-label="Deshacer"]').click();
  assert.equal(await text.locator("p").count(), 2);
  assert.deepEqual(await text.locator("p").allTextContents(), [
    "Primer párrafo con enlace.",
    "Segundo párrafo.",
  ]);
  await page.click(".draftReview summary");
  await page
    .locator(".draftReview")
    .getByText("Revisar · Crédito de portada", { exact: true })
    .click();
  assert(
    await page
      .locator('[name="coverCredit"]')
      .evaluate((e) => e === document.activeElement),
  );
  await page.click(".draftReview summary");
  await page.click(".toggleFocus");
  await page.locator(".columnStudio.focused").waitFor();
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    assert(
      await page
        .locator(".columnStudio")
        .evaluate((f) => f.scrollWidth <= f.clientWidth),
    );
  }
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".columnStudio.focused").count(), 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    const node = document.querySelector(".tiptap p").firstChild;
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, 6);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
  });
  const tool = (name) =>
    page.locator(".formatbar").getByRole("button", { name, exact: true });
  await tool("Negrita").click();
  assert.equal(await tool("Negrita").getAttribute("aria-pressed"), "true");
  await tool("Tachado").click();
  assert.equal(await text.locator("s").textContent(), "Primer");
  await tool("Quitar formato").click();
  assert.equal(await text.locator("s,strong").count(), 0);
  assert.equal(await tool("Negrita").getAttribute("aria-pressed"), "false");
  page.once("dialog", (d) => d.accept("https://example.test/lectura"));
  await page
    .locator(".formatbar")
    .getByRole("button", { name: "Enlace", exact: true })
    .click();
  assert.equal(await text.locator("a").textContent(), "Primer");
  await text.press("Control+End");
  await text.press("Enter");
  await text.pressSequentially("https://youtu.be/dQw4w9WgXcQ");
  await text.press("Enter");
  await text.locator('section[data-block="video"]').waitFor();
  await page.route("**/api/illustrations", (r) =>
    r.fulfill({
      json: {
        src: "https://res.cloudinary.com/demo/image/upload/v1/prueba.webp",
      },
    }),
  );
  await page
    .locator(".formatbar")
    .getByRole("button", { name: "+ Imagen", exact: true })
    .click();
  await page.setInputFiles(".photoForm [name=file]", {
    name: "prueba.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5xkAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await page.fill(".photoForm [name=caption]", "Pie de prueba");
  await page.fill(".photoForm [name=credit]", "Crédito de prueba");
  await page.fill(".photoForm [name=alt]", "Una imagen de prueba");
  await page.locator(".photoForm .btn").click();
  await text.locator("figure").waitFor();
  await page.getByText("Herramientas de escritura", { exact: true }).click();
  await page
    .locator(".workbox input[accept*=docx]")
    .first()
    .setInputFiles({
      name: "columna.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Importación segura\r\n<em>Literal</em>"),
    });
  await text.getByText("<em>Literal</em>", { exact: true }).waitFor();
  await text.press("Control+End");
  await text.press("Enter");
  await page.getByRole("button", { name: "Tabla", exact: true }).click();
  await text.locator("table").waitFor();
  await text.press("Control+End");
  page.once("dialog", (d) => d.accept("Archivo de prueba"));
  await page.locator(".workbox input[multiple]").setInputFiles(
    ["uno.png", "dos.png"].map((name) => ({
      name,
      mimeType: "image/png",
      buffer: Buffer.from("imagen simulada"),
    })),
  );
  await text.locator('section[data-block="gallery"] figure').nth(1).waitFor();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page
    .getByRole("button", { name: "Guardar borrador", exact: true })
    .click();
  await page.getByText("Audiencia del blog", { exact: true }).waitFor();
  assert.equal(await page.locator('a[href="#ventas"]').count(), 0);
  const row = page.locator("[data-work-state]").filter({ hasText: title });
  const edit = await row
    .getByRole("link", { name: "Editar", exact: true })
    .getAttribute("href");
  const id = edit.split("/").pop();
  await page.evaluate(async (id) => {
    const work = (await api("panel")).works.find((w) => w.id === id);
    const owner = (await api("session")).user.id;
    const cached = {
      ...work,
      price: "0",
      signature: "pen",
      penName: "Firma recuperada",
    };
    sessionStorage.setItem("draft:" + owner + ":" + id, JSON.stringify(cached));
  }, id);
  await row.getByRole("link", { name: "Editar", exact: true }).click();
  await page.locator(".formatbar button").first().waitFor();
  await page
    .getByRole("button", { name: "Recuperar copia de esta pestaña" })
    .click();
  assert.equal(await page.inputValue("[name=penName]"), "Firma recuperada");
  assert.equal(await page.inputValue("[name=signature]"), "pen");
  assert.equal(
    await text.locator("a").first().getAttribute("href"),
    "https://example.test/lectura",
  );
  assert.match(
    await text.locator("figcaption").first().textContent(),
    /Pie de prueba.*Crédito de prueba/s,
  );
  await text.locator('section[data-block="video"]').waitFor();
  assert.equal(await text.locator("table tr").count(), 3);
  assert.equal(
    await text.locator('section[data-block="gallery"] figure').count(),
    2,
  );
  await text.getByText("<em>Literal</em>", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Publicar", exact: true }).click();
  await page.getByText("Audiencia del blog", { exact: true }).waitFor();
  await open("/obra/" + id);
  await page.locator(".essay").waitFor();
  assert.match(
    await page.locator(".essay .byline").first().textContent(),
    /Firma recuperada/,
  );
  await page.getByRole("button", { name: /Reproducir en YouTube/ }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  const { zipSync, strToU8 } = createRequire(pathToFileURL("package.json"))(
    "fflate",
  );
  const zip = {
    name: "medium.zip",
    mimeType: "application/zip",
    buffer: Buffer.from(
      zipSync({
        "posts/draft_medio-abcdef123456.html": strToU8(
          '<article><h1 class="p-name">Una voz importada</h1><section class="e-content"><p>Primera <strong>historia</strong></p></section></article>',
        ),
        "posts/2024-05-01_otro-abcdef123457.html": strToU8(
          '<article><h1 class="p-name">Segunda voz</h1><section class="e-content"><figure><img src="https://miro.medium.com/img"><figcaption>Firma de imagen</figcaption></figure><p>Final</p></section></article>',
        ),
      }),
    ),
  };
  await open("/#panel-blog");
  await page.locator('a[href="#importar-medium"]').click();
  const choose = () =>
    page.locator("#mediumImport input[type=file]").setInputFiles(zip);
  await choose();
  await page.locator(".mediumRow").nth(1).waitFor();
  await page.locator(".mediumRow > details > summary").first().click();
  await page.locator(".mediumRow .articleBody strong").first().waitFor();
  await audit(page, "importar de Medium");
  const picks = page.locator(".mediumPick input");
  await picks.last().uncheck();
  await page.getByLabel("Tema común").fill("Cultura");
  await page.getByText("Aplicar a la selección", { exact: true }).click();
  const genres = page.locator(".mediumRow [name=genre]");
  assert.equal(await genres.first().inputValue(), "Cultura");
  assert.notEqual(await genres.last().inputValue(), "Cultura");
  await picks.last().check();
  const run = page.locator(".mediumRun .run");
  const pause = page.locator(".mediumRun .pause");
  let release;
  const hold = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(
    "**/api/medium/draft",
    async (route) => {
      await hold;
      await route.continue();
    },
    { times: 1 },
  );
  const requested = page.waitForRequest("**/api/medium/draft");
  await run.click();
  await requested;
  await pause.click();
  release();
  await page.getByText(/En pausa · 1 de 2/).waitFor();
  await page.reload();
  await choose();
  await page.getByText(/1 ya importados/).waitFor();
  assert.equal(await page.locator(".mediumPick input:checked").count(), 1);
  await page.route("**/api/medium/asset", (route) =>
    route.fulfill({ status: 502, json: { error: "Imagen no disponible" } }),
  );
  await run.click();
  await page.getByText(/Pendiente · Imagen no disponible/).waitFor();
  await page.locator(".mediumRow > details > summary").last().click();
  await page.locator(".mediumRow [name=skip]").check();
  await run.click();
  await page.getByText(/Proceso terminado · 1 de 1/).waitFor();
  await page.locator(".outcome a").first().click();
  await page.locator(".tiptap strong").waitFor();
  assert.equal(
    await page.locator(".headline").inputValue(),
    "Una voz importada",
  );
  await open("/#importar-medium");
  const docx = zipSync({
    "[Content_Types].xml": strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    ),
    "word/document.xml": strToU8(
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Texto desde Word</w:t></w:r></w:p></w:body></w:document>',
    ),
  });
  await page.locator("#mediumImport .mediumIntro input").setInputFiles({
    name: "Crónica.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: Buffer.from(docx),
  });
  await page.getByText("Crónica", { exact: true }).waitFor();
  await page.locator(".mediumRow > details > summary").first().click();
  await page.getByText("Texto desde Word", { exact: true }).waitFor();
  await page.locator("#mediumImport .mediumIntro input").setInputFiles({
    name: "voz.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("# Viaje editorial\n\nVoz **propia**."),
  });
  await page.getByText("Viaje editorial", { exact: true }).waitFor();
  await run.click();
  await page.getByText(/Proceso terminado · 1 de 1/).waitFor();
  await open("/#panel-blog");
  await page.locator('a[href="#exportar"]').click();
  await page.route("https://res.cloudinary.com/**", (r) =>
    r.fulfill({ status: 404, headers: { "Access-Control-Allow-Origin": "*" } }),
  );
  await page.locator("#exportLibrary [name=drafts]").check();
  await audit(page, "exportar publicaciones");
  const pendingFile = page.waitForEvent("download");
  await page.getByRole("button", { name: "Preparar ZIP" }).click();
  const download = await pendingFile;
  const { unzipSync, strFromU8 } = createRequire(pathToFileURL("package.json"))(
    "fflate",
  );
  const files = unzipSync(
    await (await import("node:fs/promises")).readFile(await download.path()),
  );
  const index = JSON.parse(strFromU8(files["indice.json"]));
  const imported = index.works.find((w) => w.title === "Viaje editorial");
  assert.equal(imported.state, "DRAFT");
  assert.match(
    strFromU8(files[imported.folder + "/texto.md"]),
    /\*\*propia\*\*/,
  );
  assert(
    !index.warnings.some((w) => w.src === "/hills.webp"),
    JSON.stringify(index.warnings),
  );
  assert(Object.keys(files).some((path) => path.startsWith("imagenes/")));
  assert.deepEqual(errors, []);
  console.log(
    "Blog, párrafos, selección de enlaces, YouTube, imagen con créditos y recuperación del seudónimo verificados. Cloudinary se simula en esta prueba.",
  );
} finally {
  await browser.close();
}
