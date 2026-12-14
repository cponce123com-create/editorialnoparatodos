import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const example = JSON.parse(readFileSync("examples.json"));
const works = example.map((x, i) => ({
  ...x,
  id: "demo" + i,
  author: { name: x.name, id: "u" + i, bio: x.bio },
  authorId: "u" + i,
  count: 0,
}));
async function view(path) {
  const { window: w } = new JSDOM(readFileSync("template.html", "utf8"), {
    url: "https://example.test" + path,
    runScripts: "outside-only",
  });
  w.HTMLCanvasElement.prototype.getContext = () => ({});
  w.fetch = async (url) => ({
    ok: true,
    json: async () =>
      url.includes("/read/")
        ? works.find((x) => x.id === url.split("/").pop())
        : { works },
  });
  await w.eval(readFileSync("public/app.js", "utf8"));
  return w;
}
test("Inicio, giro lateral y contraportada", async () => {
  let w = await view("/");
  assert.equal(w.document.querySelectorAll(".card").length, 6);
  assert.equal(w.document.querySelectorAll(".story").length, 4);
  for (let n of [90, 180]) {
    w.rotate(n);
    assert.match(
      w.document.querySelector(".book").style.transform,
      new RegExp(n + "deg"),
    );
  }
  w.close();
});
test("Columna gratuita con enlaces propios", async () => {
  let w = await view("/obra/demo6");
  assert(
    w.document.querySelector(".prose").textContent.includes(works[6].content),
  );
  assert(w.document.querySelector("a[download]"));
  assert.equal(w.document.querySelectorAll(".share a").length, 2);
  w.close();
});
test("La muestra comercial no tiene descarga", async () => {
  let w = await view("/obra/demo0#leer");
  assert(!w.document.querySelector("a[download]"));
  assert(
    w.document
      .querySelector(".prose")
      .textContent.includes(works[0].content.split("\n")[0]),
  );
  w.close();
});
test("Revista, seguimiento y guardados por navegador", async () => {
  const w = await view("/revista");
  assert.equal(w.document.querySelectorAll(".entry").length, 4);
  w.follow("u6");
  w.changeStream("Siguiendo");
  assert.equal(w.document.querySelectorAll(".entry").length, 1);
  w.favorite("demo6");
  w.changeStream("Guardados");
  assert.equal(w.document.querySelectorAll(".entry").length, 1);
  w.close();
});
test("Muestra comercial con límite global y prólogo", async () => {
  const { sample } = await import("./public/import.mjs");
  const parts = [
    "Prólogo Breve inicio",
    "Capítulo uno " + "palabra ".repeat(500),
    "Capítulo dos " + "final ".repeat(500),
  ];
  const text = sample(parts);
  assert(text.startsWith("Prólogo Breve inicio"));
  assert(text.split(/\s+/).length < 160);
});
test("Para ti prioriza autores seguidos sin alterar el catálogo", async () => {
  const w = await view("/revista");
  w.follow("u9");
  w.changeStream("Para ti");
  assert.equal(
    w.document.querySelector(".entryLink").getAttribute("href"),
    "/obra/demo9",
  );
  assert.equal(w.document.querySelectorAll(".entry").length, 4);
  w.close();
});
test("La vista previa muestra un reproductor por audio y espera para cargar YouTube", async () => {
  const w = await view("/revista");
  const dialog = w.document.querySelector("dialog");
  dialog.showModal = () => {};
  w.popup(`<div class="articleBody">
  <section data-block="audio"><a href="https://example.org/audio.mp3">Audio</a></section>
  <section data-block="video"><a href="https://youtu.be/abcdefghijk">Video</a></section>
  </div>`);
  w.hydrate(dialog);
  assert.equal(dialog.querySelectorAll("audio").length, 1);
  assert.equal(dialog.querySelector("audio").preload, "none");
  assert.equal(dialog.querySelector("iframe"), null);
  dialog.querySelector("section button").click();
  assert.equal(
    dialog.querySelector("iframe").src,
    "https://www.youtube-nocookie.com/embed/abcdefghijk",
  );
  w.close();
});
