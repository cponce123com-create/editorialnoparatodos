import test from "node:test";
import assert from "node:assert/strict";
import { chapters, collections, epub, jacket, pdf, sample } from "./books.js";
import { strFromU8, unzipSync } from "fflate";
import sharp from "sharp";
const url = "https://example.test/obra/test";
const book = {
  work: {
    title: "Lima & el mar",
    summary: "Orillas del Perú",
    genre: "Crónica",
    cents: 1000,
    content: "Fragmento público",
  },
  collection: "originales",
  authorName: "Ana Pérez",
  credits: "Ilustración de Juan",
  rights: "© Ana",
  biography: "Escritora",
  dedication: "Para ti",
  manuscript:
    "## Prólogo\nRecuerdos.\n## Capítulo 1\nLa casa del <puerto>.\n## Final\nTexto reservado.",
  updated: new Date(),
};
test("EPUB con índice navegable, capítulos, metadatos y recursos", async () => {
  const bytes = await epub(book, url),
    files = unzipSync(bytes);
  assert.equal(Object.keys(files)[0], "mimetype");
  assert.equal(strFromU8(files.mimetype), "application/epub+zip");
  assert.equal(bytes.readUInt16LE(8), 0);
  assert.match(strFromU8(files["book.opf"]), /Lima &amp; el mar/);
  assert.match(strFromU8(files["nav.xhtml"]), /Capítulo 1/);
  assert.match(strFromU8(files["p4.xhtml"]), /La casa del &lt;puerto&gt;/);
  assert.match(strFromU8(files["p2.xhtml"]), /Para ti/);
  assert.match(
    strFromU8(files["back.xhtml"]),
    /https:\/\/example.test\/obra\/test/,
  );
  for (const m of strFromU8(files["book.opf"]).matchAll(/href="([^"]+)"/g))
    assert(files[m[1]]);
});
test("Seis colecciones con portadas diferentes y PDF digital", async () => {
  const outputs = new Set();
  for (const collection of Object.keys(collections)) {
    const cover = await jacket({ ...book, collection }, url);
    const meta = await sharp(cover).metadata();
    assert.deepEqual([meta.width, meta.height], [1000, 1500]);
    outputs.add(cover.toString("base64"));
  }
  assert.equal(outputs.size, 6);
  const bytes = await pdf(book, url);
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
});
test("El generador acota la muestra incluso con textos muy breves", () => {
  assert.equal(chapters(book.manuscript).length, 3);
  for (const text of [
    "Hola",
    "Un texto corto",
    book.manuscript,
    "Palabras ".repeat(8000),
  ]) {
    const cut = sample(text);
    assert(cut.length <= Math.min(4500, Math.floor(text.length * 0.22)));
    assert.notEqual(cut, text);
  }
});
