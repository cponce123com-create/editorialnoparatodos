import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { unzipSync, strFromU8 } from "fflate";
import { exportFiles } from "./export-library.js";
test("El ZIP de autor conserva originales, reutiliza fotos y avisa si faltan recursos", async () => {
  const doc = new JSDOM("", { url: "https://example.org/" }).window.document;
  const work = {
    id: "uno",
    title: "../Obra <script>",
    kind: "Libro",
    content: "Original íntegro",
    author: { name: "Ana" },
    penName: "Sol",
    cover: "/foto.webp",
    gallery: ["/foto.webp", "/falta.png"],
    summary: "Prueba",
    state: "DRAFT",
  };
  let calls = 0;
  const out = await exportFiles(
    async (_, o) => ({
      owner: "a",
      next: o.cursor ? null : "uno",
      works: o.cursor
        ? [{ ...work, id: "dos", articleHtml: "<p><strong>Blog</strong></p>" }]
        : [work],
    }),
    {},
    doc,
    () => {},
    async (src) => {
      calls++;
      if (src.includes("falta")) throw Error("fallo");
      return { bytes: new Uint8Array([1, 2]), ext: "webp" };
    },
  );
  assert.equal(calls, 2);
  assert.equal(out.warnings.length, 1);
  const files = unzipSync(out.bytes),
    read = (p) => strFromU8(files[p]);
  assert.match(read("publicaciones/0001/index.html"), /Original íntegro/);
  assert.match(read("publicaciones/0002/texto.md"), /\*\*Blog\*\*/);
  assert.match(
    read("publicaciones/0002/index.html"),
    /\.\.\/\.\.\/imagenes\/1.webp/,
  );
  assert.doesNotMatch(read("index.html"), /<script>/);
  assert.equal(
    JSON.parse(read("publicaciones/0001/datos.json")).signature,
    "Sol",
  );
  assert.equal(files["imagenes/1.webp"].length, 2);
});
