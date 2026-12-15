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
async function view(path, respond) {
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
  if (respond) w.fetch = respond;
  await w.eval(
    readFileSync("public/events.js", "utf8") +
      "\n" +
      readFileSync("public/actions.js", "utf8") +
      "\n" +
      readFileSync("public/explore.js", "utf8") +
      "\n" +
      readFileSync("public/audience.js", "utf8") +
      "\n" +
      readFileSync("public/features.js", "utf8") +
      "\n" +
      readFileSync("public/folios.js", "utf8") +
      "\n" +
      readFileSync("public/management.js", "utf8") +
      "\n" +
      readFileSync("public/app.js", "utf8"),
  );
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
test("Índice y notas al pie conservan el texto y evitan enlaces duplicados", async () => {
  const w = await view("/revista");
  const article = w.document.createElement("article");
  article.className = "articleBody";
  article.innerHTML =
    "<h2>La orilla</h2><p>Una frase[1]</p><p>[1] Referencia</p>";
  w.document.body.append(article);
  w.contents(w.document);
  w.contents(w.document);
  assert.equal(article.querySelectorAll(".toc button").length, 1);
  assert.equal(article.querySelectorAll(".footlink").length, 1);
  assert.equal(article.querySelector(".footlink").textContent, "[1]");
  w.close();
});
test("Las colecciones no muestran citas ni interpretan HTML del lector", async () => {
  const w = await view("/revista");
  const html = w.stacks([
    { kind: "notes", target: "demo1", value: "Secreto" },
    { kind: "collection", target: "demo1", value: "<b>Mar</b>" },
  ]);
  assert.match(html, /&lt;b&gt;Mar/);
  assert.doesNotMatch(html, /Secreto|<b>/);
  w.close();
});
test("La búsqueda paginada conserva filtros, descarta respuestas antiguas y no descarga el catálogo entero", async () => {
  const calls = [];
  let release;
  const w = await view("/catalogo", async (path, options) => {
    let result;
    if (path === "/api/session") result = {};
    else if (path === "/api/catalog?pagina=1")
      result = { works: works.slice(0, 2), pagination: { page: 1, total: 14 } };
    else {
      calls.push(path);
      const body = JSON.parse(options.body);
      calls.push(body);
      if (body.q === "vieja")
        await new Promise((resolve) => (release = resolve));
      result = { works: [works[body.q === "vieja" ? 0 : 1]], total: 14 };
    }
    return { ok: true, json: async () => result };
  });
  try {
    const q = w.document.querySelector("#q");
    q.value = "vieja";
    const previous = w.filter();
    q.value = "Herbaroi";
    w.document.querySelector("#discoverType").value = "free";
    w.document.querySelector("#catalogOrder").value = "title";
    await w.filter();
    release();
    await previous;
    assert.equal(
      w.document.querySelector("#results .card").getAttribute("href"),
      "/obra/demo1",
    );
    assert(w.document.querySelector(".pageLinks button"));
    await w.filter(2);
    assert.equal(calls[4], "/api/discover");
    assert.equal(calls[5].page, 2);
    assert.equal(calls[5].q, "Herbaroi");
    assert.equal(calls[5].mode, "free");
    assert.equal(calls[5].sort, "title");
    assert(!calls.includes("/api/catalog"));
  } finally {
    w.close();
  }
});
test("Herramientas muestra descargas locales de Lee.pe y excluye libros de pago", async () => {
  const w = await view("/#herramientas");
  try {
    assert.match(w.document.querySelector("main").textContent, /Escribiendo/);
    w.leeGuide("demo0");
    assert(!w.document.querySelector("dialog a[download]"));
    w.HTMLDialogElement.prototype.showModal = function () {};
    w.leeGuide("demo6");
    assert.deepEqual(
      [...w.document.querySelectorAll("dialog a[download]")].map(
        (a) => a.pathname,
      ),
      ["/api/epub/demo6", "/api/pdf/demo6"],
    );
  } finally {
    w.close();
  }
});
test("Escribiendo conserva el orden del EPUB y rechaza capítulos faltantes", async (t) => {
  const { window } = new JSDOM("");
  globalThis.DOMParser = window.DOMParser;
  t.after(() => {
    delete globalThis.DOMParser;
    window.close();
  });
  const { epub } = await import("./public/import.mjs");
  const zip = await import("fflate");
  const files = {
    "META-INF/container.xml":
      '<container><rootfile full-path="EPUB/package.opf"/></container>',
    "EPUB/package.opf":
      '<package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Río</dc:title><dc:creator>Ana</dc:creator></metadata><manifest><item id="a" href="a.xhtml"/><item id="b" href="b.xhtml"/></manifest><spine><itemref idref="cover" linear="no"/><itemref idref="b"/><itemref idref="a"/></spine></package>',
    "EPUB/b.xhtml":
      '<html><body><h1 class="chapter-title">Inicio</h1><p>Uno</p></body></html>',
    "EPUB/a.xhtml":
      "<html><head><title>Fin</title></head><body><p>Dos</p></body></html>",
  };
  const read = () =>
    epub(
      zip.zipSync(
        Object.fromEntries(
          Object.entries(files).map(([k, v]) => [k, zip.strToU8(v)]),
        ),
      ),
      true,
      zip,
    );
  assert.deepEqual(await read(), {
    title: "Río",
    author: "Ana",
    chapters: ["## Inicio\nUno", "## Fin\nDos"],
  });
  delete files["EPUB/a.xhtml"];
  await assert.rejects(read(), /Falta un capítulo/);
});
test("Catálogo directo y cubiertas ligeras de Cloudinary", async () => {
  const w = await view("/catalogo");
  try {
    assert(w.document.querySelector("#genre"));
    const url =
      "https://res.cloudinary.com/editorial/image/upload/v100/obra.webp";
    assert.match(w.jacketSource(url), /w_520,q_auto,f_auto\/v100/);
    assert.equal(
      w.jacketSource(url.replace("v100/", "")),
      w.jacketSource(url).replace("v100/", ""),
    );
    assert.equal(w.jacketSource(w.jacketSource(url)), w.jacketSource(url));
    assert.equal(w.jacketSource("/0.webp"), "/0.webp");
  } finally {
    w.close();
  }
});
test("Subrayar la segunda aparición conserva formato y separa la nota del texto", async () => {
  const w = await view("/obra/demo6");
  try {
    const p = w.document.querySelector(".prose");
    p.innerHTML = "Lima y <strong>Lima</strong>";
    w.localStorage.setItem(
      "marks:demo6",
      JSON.stringify([
        { quote: "Lima", start: 7, part: 0, note: "<b>personal</b>" },
      ]),
    );
    w.paintMarks("demo6");
    assert.equal(p.querySelector("strong mark").textContent, "Lima");
    assert.equal(p.textContent, "Lima y Lima");
    assert(!w.document.querySelector("#annotations b"));
    w.setReading("font", "Verdana");
    assert.equal(p.style.fontFamily, "Verdana");
  } finally {
    w.close();
  }
});

test("Las observaciones de edición se guardan y resuelven sin alterar las notas del lector", async () => {
  const w = await view("/");
  try {
    const calls = [];
    w.HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    w.fetch = async (url, options) => {
      if (options.body) calls.push([url, JSON.parse(options.body)]);
      return {
        ok: true,
        json: async () =>
          options.body
            ? { ok: true }
            : [
                {
                  id: "note1",
                  quote: "Puerto",
                  name: "Ana",
                  body: "Revisar",
                  done: false,
                },
              ],
      };
    };
    assert.equal(typeof w.saveReaderAnnotation, "function");
    await w.saveAnnotation("demo6", { quote: "Puerto", body: "Revisar" });
    assert.match(
      w.document.querySelector(".annotation").textContent,
      /Resolver/,
    );
    await w.saveAnnotation("demo6", { id: "note1", done: true });
    assert.deepEqual(calls, [
      ["/api/notes/demo6", { quote: "Puerto", body: "Revisar" }],
      ["/api/notes/demo6", { id: "note1", done: true }],
    ]);
  } finally {
    w.close();
  }
});
test("La portada escapa anuncios y respeta los bloques configurados", async () => {
  const w = await view("/");
  try {
    const section = w.document.createElement("div");
    section.innerHTML = w.home(
      {
        label: "Hoy",
        heading: "Más libros",
        palette: "bosque",
        count: 3,
        announcement: "<img onerror=alert(1)>",
        rail: false,
        magazine: false,
      },
      1,
    );
    assert(!section.querySelector(".homeNotice img,.rail,.dark"));
    assert.equal(section.querySelectorAll(".card").length, 3);
    assert.equal(section.querySelector(".hero h1").textContent, works[1].title);
    assert.equal(w.royaltyFor({ rateBps: 3500, cents: 1599 }), 560);
    assert.equal(w.royaltyFor({ rateBps: null, cents: 1599 }), null);
  } finally {
    w.close();
  }
});
test("El aviso visitor se cierra y no reaparece al confirmar", () => {
  const dom = new JSDOM("<html><body></body></html>", {
    url: "https://example.test",
    runScripts: "outside-only",
  });
  const w = dom.window;
  try {
    w.eval(readFileSync("public/cookie-notice.js", "utf8"));
    w.document.dispatchEvent(new w.Event("DOMContentLoaded"));
    const notice = w.document.querySelector(".cookieNotice");
    assert.equal(notice.querySelector("a").pathname, "/cookies");
    notice.querySelector("button").click();
    assert(!w.document.querySelector(".cookieNotice"));
    w.document.dispatchEvent(new w.Event("DOMContentLoaded"));
    assert(!w.document.querySelector(".cookieNotice"));
  } finally {
    w.close();
  }
});
test("Los enlaces antiguos migran a rutas públicas reales", async () => {
  const w = await view("/#herramientas");
  try {
    assert.equal(w.location.pathname, "/herramientas");
    assert.equal(w.location.hash, "");
    assert(w.document.querySelector('nav a[href="/autores"]'));
    assert.match(w.document.querySelector("main").textContent, /Escribiendo/);
  } finally {
    w.close();
  }
});
test("Las acciones delegadas transportan datos como texto y reemplazan listeners sin duplicarlos", async () => {
  const w = await view("/");
  try {
    const id = "dato'\"><img src=x onerror=alert(1)>";
    let calls = [];
    w.review = (value) => calls.push(value);
    w.document.querySelector("main").innerHTML = w.reviewButton(id);
    const button = w.document.querySelector("main button");
    assert(!w.document.querySelector("main img"));
    assert(!button.hasAttribute("onclick"));
    button.click();
    assert.deepEqual(calls, [id]);
    w.bindUIEvent(button, "click", () => calls.push("reemplazado"));
    w.bindUIEvent(button, "click", () => calls.push("último"));
    button.click();
    assert.deepEqual(calls, [id, "último"]);
  } finally {
    w.close();
  }
});
test("Las direcciones de portadas y galería no pueden introducir atributos HTML", async () => {
  const w = await view("/");
  try {
    const value = '/x" onerror="alert(1)';
    const work = { ...works[0], cover: value, gallery: [value] };
    const area = w.document.createElement("div");
    area.innerHTML = w.cards([work]) + w.gallery(work);
    assert(!area.querySelector("[onerror]"));
    assert.equal(area.querySelector("img").getAttribute("src"), value);
  } finally {
    w.close();
  }
});
test("Saltar al contenido mueve el foco sin cambiar la ruta", async () => {
  const w = await view("/");
  try {
    w.HTMLElement.prototype.scrollIntoView = function () {};
    const url = w.location.href;
    w.document.querySelector(".skipLink").click();
    assert.equal(w.document.activeElement.id, "contenido");
    assert.equal(w.location.href, url);
  } finally {
    w.close();
  }
});
test("Un cambio de ruta enfoca el título y anuncia la sección", async () => {
  const w = await view("/");
  try {
    w.history.replaceState(null, "", "/editorial");
    await w.render();
    const heading = w.document.querySelector("main h1");
    assert.equal(w.document.activeElement, heading);
    assert.equal(heading.getAttribute("tabindex"), "-1");
    assert.equal(
      w.document.querySelector("#routeAnnouncement").textContent,
      "La editorial",
    );
    const button = w.document.createElement("button");
    w.document.body.append(button);
    button.focus();
    await w.render();
    assert.equal(w.document.activeElement, button);
  } finally {
    w.close();
  }
});
test("Los campos públicos con placeholder tienen nombre accesible", async () => {
  for (const path of ["/revista", "/obra/demo6"]) {
    const w = await view(path);
    try {
      for (const field of w.document.querySelectorAll(
        "main input[placeholder],main textarea[placeholder]",
      )) {
        assert(
          field.hasAttribute("aria-label") ||
            field.closest("label") ||
            (field.id &&
              w.document.querySelector('label[for="' + field.id + '"]')),
        );
      }
    } finally {
      w.close();
    }
  }
});
test("Las estrellas describen la escala y anuncian el botón seleccionado", async () => {
  const w = await view("/obra/demo6");
  try {
    w.HTMLDialogElement.prototype.showModal = function () {};
    const group = w.document.querySelector(".stars");
    assert.equal(group.getAttribute("role"), "group");
    assert(
      w.document
        .getElementById(group.getAttribute("aria-describedby"))
        .textContent.includes("1 a 5"),
    );
    assert.equal(group.querySelectorAll('[aria-pressed="false"]').length, 5);
    await w.vote("demo6", 4);
    const selected = w.document.querySelector('.stars [aria-pressed="true"]');
    assert.equal(selected.getAttribute("aria-label"), "4 estrellas");
  } finally {
    w.close();
  }
});
test("Las imágenes de autor y galería tienen alternativas descriptivas y distintas", async () => {
  const w = await view("/");
  try {
    const el = w.document.createElement("div");
    el.innerHTML =
      w.author({ id: "ana", name: "Ana", photo: "/0.webp" }) +
      w.gallery({ title: "Mar", gallery: ["/0.webp", "/1.webp"] }) +
      w.coverFigure({ cover: "/0.webp", coverAlt: "Una barca sobre el mar" });
    assert.equal(el.querySelector(".portrait").alt, "Retrato de Ana");
    const labels = [...el.querySelectorAll(".photos img")].map((i) => i.alt);
    assert.equal(new Set(labels).size, 2);
    assert.equal(el.querySelector(".leadPhoto").alt, "Una barca sobre el mar");
  } finally {
    w.close();
  }
});
test("El subtítulo del logo tiene al menos 12 píxeles", async () => {
  const w = await view("/");
  try {
    assert(
      parseFloat(
        w.getComputedStyle(w.document.querySelector(".logo small")).fontSize,
      ) >= 12,
    );
  } finally {
    w.close();
  }
});
test("Un cierre tardío respeta el foco elegido después de salir del diálogo", async () => {
  const w = await view("/");
  try {
    const menu = w.document.querySelector("header .mobile");
    const next = w.document.querySelector('[aria-label="Siguiente destacado"]');
    const dialog = w.document.querySelector("dialog");
    dialog.showModal = () => {
      dialog.open = true;
    };
    menu.focus();
    w.popup("<p>Menú</p>");
    dialog.open = false;
    next.focus();
    dialog.dispatchEvent(new w.Event("close"));
    assert.equal(w.document.activeElement, next);
  } finally {
    w.close();
  }
});
test("Cerrar un diálogo devuelve el foco al control original incluso tras reemplazar su contenido", async () => {
  const w = await view("/");
  try {
    w.HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    w.HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new w.Event("close"));
    };
    const button = w.document.createElement("button");
    button.textContent = "Abrir";
    w.document.body.append(button);
    button.focus();
    w.popup('<h2>Primero</h2><button id="inner">Otro paso</button>');
    w.document.querySelector("#inner").focus();
    w.popup('<h2>Segundo</h2><button id="final">Cerrar</button>');
    w.document.querySelector("#final").focus();
    w.document.querySelector("dialog").close();
    assert.equal(w.document.activeElement, button);
  } finally {
    w.close();
  }
});

test("El blog permite seguir seudónimos y separa sus filas del directorio de autores", async () => {
  const w = await view("/blog");
  try {
    const row = w.document.querySelector(".voiceList .voiceRow");
    assert(row.querySelector(".face"));
    assert(!row.closest(".voices"));
    const id = "firma-123456789";
    assert.match(w.followButton(id), /aria-pressed="false"/);
    await w.follow(id);
    assert.match(w.followButton(id), /aria-pressed="true"/);
  } finally {
    w.close();
  }
});

test("El catálogo por género solo muestra libros y conserva la vista de lista al filtrar", async () => {
  const w = await view("/#catalogo");
  try {
    const q = (s) => w.document.querySelector(s);
    assert(!q('#discoverType option[value="mag"]'));
    q('[data-layout="list"]').click();
    q("#q").value = "Herbario";
    w.filter();
    assert(q("#results.listView .cardAuthor"));
    assert.equal(
      q('[data-layout="list"]').getAttribute("aria-pressed"),
      "true",
    );
    q('[data-layout="grid"]').click();
    assert(!q("#results.listView"));
    w.history.replaceState(null, "", "/catalogo#buscar");
    await w.render();
    assert(q('#discoverType option[value="mag"]'));
  } finally {
    w.close();
  }
});
test("La ficha del autor muestra la cantidad y el lector evita repetir el género", async () => {
  const w = await view("/obra/demo6");
  try {
    const label = w.document.querySelector(".readerGenre").textContent;
    assert.equal(
      label,
      [...new Set([works[6].kind, works[6].genre])].join(" · "),
    );
    w.history.replaceState(null, "", "/autor/u6");
    await w.render();
    assert.match(
      w.document.querySelector(".profileMeta").textContent,
      /1 publicación/,
    );
    assert(w.document.querySelector(".profileTitle .follow"));
  } finally {
    w.close();
  }
});

test("Un fallo de sesión no bloquea el catálogo y la vista persiste", async () => {
  const w = await view("/catalogo?pagina=2", async (path) => {
    if (path === "/api/session") throw Error("Sin conexión");
    assert.equal(path, "/api/catalog?pagina=2");
    return {
      ok: true,
      json: async () => ({
        works: works.slice(0, 2),
        pagination: { total: 14, page: 2 },
      }),
    };
  });
  try {
    const q = (s) => w.document.querySelector(s);
    assert(q(".sessionWarning"));
    assert.equal(q(".pageLinks a").getAttribute("href"), "/catalogo");
    q('[data-layout="list"]').click();
    await w.render();
    assert(q("#results.listView"));
    assert.equal(
      q('[data-layout="list"]').getAttribute("aria-pressed"),
      "true",
    );
  } finally {
    w.close();
  }
});

test("El blog conserva el enlace a la página y vuelve a la primera al buscar", async () => {
  const rows = Array.from({ length: 14 }, (_, i) => ({
    ...works[6],
    id: "b" + i,
    title: "Texto " + i,
  }));
  const w = await view("/blog?pagina=2&camp=prueba", async () => ({
    ok: true,
    json: async () => ({ works: rows }),
  }));
  try {
    assert.equal(w.document.querySelectorAll("#entries .entry").length, 2);
    assert.equal(
      w.document.querySelector(".pageLinks a").getAttribute("href"),
      "/blog?camp=prueba",
    );
    w.refreshEntries();
    assert.equal(w.location.search, "?camp=prueba");
    assert.equal(w.document.querySelectorAll("#entries .entry").length, 12);
  } finally {
    w.close();
  }
});

test("Cambiar de destacado mantiene el foco y el resto de la portada", async () => {
  const w = await view("/");
  try {
    const q = (s) => w.document.querySelector(s);
    const old = q(".newBooks");
    const button = q('[aria-label="Siguiente destacado"]');
    button.focus();
    button.click();
    assert.equal(q(".hero h1").textContent, works[1].title);
    assert.equal(old, q(".newBooks"));
    assert.equal(
      w.document.activeElement,
      q('[aria-label="Siguiente destacado"]'),
    );
    assert(q(".rail span[aria-hidden=true][inert]"));
    q('[aria-label="Anterior destacado"]').click();
    assert.equal(q(".hero h1").textContent, works[0].title);
  } finally {
    w.close();
  }
});
test("El panel divide las filas y filtra todas las páginas sin distinguir tildes", async () => {
  const w = await view("/");
  try {
    const q = (s) => w.document.querySelector(s);
    q("main").innerHTML =
      '<input id="workFilter"><input id="workQuery"><output id="workCount"></output><div id="workPages"></div>' +
      Array.from(
        { length: 21 },
        (_, i) =>
          '<div data-work-state="DRAFT"><strong>' +
          (i === 20 ? "Río" : "Campo") +
          "</strong></div>",
      ).join("");
    w.filterWorks();
    assert.equal(
      w.document.querySelectorAll("[data-work-state]:not([hidden])").length,
      20,
    );
    w.filterWorks(2);
    assert.equal(q("[data-work-state]:not([hidden])").textContent, "Río");
    q("#workQuery").value = "rio";
    w.filterWorks();
    assert.equal(q("#workCount").textContent, "1 de 21");
    assert(!q("#workPages button"));
  } finally {
    w.close();
  }
});

test("Las sugerencias explican preferencias y omiten lecturas terminadas", async () => {
  const w = await view("/");
  try {
    w.localStorage.setItem("follow" + works[1].authorId, "1");
    w.localStorage.setItem("status" + works[0].id, "Terminado");
    w.localStorage.setItem("progress" + works[2].id, "0:42");
    await w.render();
    const pick = w.document.querySelector(".homePicks .card");
    assert.equal(pick.getAttribute("href"), "/obra/demo1");
    assert.match(pick.textContent, /Sigues a /);
    assert(!w.document.querySelector('.homePicks [href="/obra/demo0"]'));
    assert.equal(w.document.querySelector(".resumeLink progress").value, 42);
  } finally {
    w.close();
  }
});

test("El modo concentración mantiene la compra, permite salir y salta a los subtítulos", async () => {
  const w = await view("/obra/demo0#leer", async (path) => ({
    ok: true,
    json: async () =>
      path.includes("/read/")
        ? { ...works[0], content: "## Inicio\nTexto de muestra\n## Final\nFin" }
        : { works },
  }));
  try {
    const q = (s) => w.document.querySelector(s);
    let target;
    w.HTMLElement.prototype.scrollIntoView = function () {
      target = this;
    };
    const focus = q('[data-action="focusReading"]');
    focus.click();
    assert.equal(focus.getAttribute("aria-pressed"), "true");
    assert(q(".concentrated [data-purchase]"));
    assert.equal(w.document.querySelectorAll(".jumpIndex button").length, 2);
    q(".jumpIndex button").click();
    assert.equal(target.textContent, "Inicio");
    w.document.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape" }));
    assert(!q(".concentrated"));
  } finally {
    w.close();
  }
});
test("La biblioteca encuentra notas y colecciones privadas y separa las lecturas terminadas", async () => {
  const rows = [
    {
      kind: "annotation",
      target: "demo0",
      value: JSON.stringify({ quote: "cita", note: "Reflexión secreta" }),
    },
    { kind: "progress", target: "demo0", value: "0:61" },
    { kind: "progress", target: "demo1", value: "0:100" },
    { kind: "status", target: "demo1", value: "Terminado" },
    { kind: "collection", target: "demo2", value: "Mi selección" },
  ];
  const w = await view("/#biblioteca", async (path) => ({
    ok: true,
    json: async () =>
      path.includes("/library")
        ? { userId: "reader", items: rows, alerts: [] }
        : path.endsWith("session")
          ? { user: { id: "reader", role: "READER", name: "Ana" } }
          : { works },
  }));
  try {
    const q = (s) => w.document.querySelector(s);
    const find = (text, kind) => {
      q("#shelfQuery").value = text;
      q("#shelfKind").value = kind;
      w.searchShelf();
      return q("#shelfMatches a")?.getAttribute("href");
    };
    assert.equal(find("reflexion", "notes"), "/obra/demo0#continuar");
    assert.equal(find("seleccion", "collection"), "/obra/demo2");
    assert.equal(find("", "finished"), "/obra/demo1");
    assert.equal(find("", "progress"), "/obra/demo0#continuar");
    assert.equal(w.document.querySelectorAll("#shelfMatches a").length, 1);
  } finally {
    w.close();
  }
});
test("El perfil solo busca y ordena publicaciones de la firma seleccionada", async () => {
  const list = [
    { ...works[0], title: "Zenit" },
    { ...works[1], authorId: "u0", author: works[0].author, title: "Árbol" },
    works[2],
  ];
  const w = await view("/autor/u0", async () => ({
    ok: true,
    json: async () => ({ works: list }),
  }));
  try {
    const q = (s) => w.document.querySelector(s);
    assert(q(".profilePick"));
    q("#profileOrder").value = "title";
    w.searchProfile();
    assert.equal(q("#books h3").textContent, "Árbol");
    q("#profileQuery").value = "arbol";
    w.searchProfile();
    assert.equal(w.document.querySelectorAll("#books .card").length, 1);
    assert(!q('#books [href="/obra/demo2"]'));
  } finally {
    w.close();
  }
});

test("El menú anuncia su estado y la cinta de novedades se puede pausar", async () => {
  const w = await view("/");
  try {
    const q = (s) => w.document.querySelector(s);
    assert.equal(w.document.activeElement, w.document.body);
    const toggle = q(".railToggle");
    for (const paused of [true, false]) {
      toggle.click();
      assert.equal(q(".newsStrip").classList.contains("paused"), paused);
      assert.equal(
        toggle.getAttribute("aria-label"),
        paused ? "Reanudar novedades" : "Pausar novedades",
      );
    }
    const dialog = q("dialog"),
      menu = q("header .mobile");
    dialog.showModal = () => {
      dialog.open = true;
    };
    menu.click();
    assert.equal(menu.getAttribute("aria-expanded"), "true");
    assert.equal(dialog.getAttribute("aria-label"), "Menú móvil");
    dialog.open = false;
    dialog.dispatchEvent(new w.Event("close"));
    assert.equal(menu.getAttribute("aria-expanded"), "false");
  } finally {
    w.close();
  }
});
test("El acceso ofrece alta por correo solo con verificación habilitada", async () => {
  for (const emailRecovery of [false, true]) {
    const w = await view("/", async () => ({
      ok: true,
      json: async () => ({ works, emailRecovery, google: true }),
    }));
    try {
      w.HTMLDialogElement.prototype.showModal = () => {};
      w.access();
      assert.equal(
        w.document
          .querySelector("dialog")
          .textContent.includes("Crear cuenta de lector"),
        emailRecovery,
      );
      assert.match(w.document.querySelector("dialog").textContent, /Google/);
    } finally {
      w.close();
    }
  }
});
test("La ficha y el perfil consultan su identificador directamente", async () => {
  for (const [path, expected] of [
    ["/obra/demo0", "obra=demo0"],
    ["/autor/u0", "autor=u0&pagina=1"],
  ]) {
    const calls = [];
    const w = await view(path, async (url) => {
      calls.push(url);
      return { ok: true, json: async () => ({ works: [works[0]] }) };
    });
    try {
      assert(calls.includes("/api/catalog?" + expected));
      assert(!calls.includes("/api/catalog"));
      assert(
        w.document.querySelector("main").textContent.includes(works[0].title),
      );
    } finally {
      w.close();
    }
  }
});

test("La guía inicial distingue libros, artículos y borradores propios", async () => {
  const w = await view("/");
  try {
    assert.match(w.firstPublication([], true), /#importar-medium/);
    assert.match(w.firstPublication([], false), /#editar/);
    assert.equal(w.firstPublication([{ state: "PUBLISHED" }], true), "");
    const guide = w.firstPublication(
      [{ id: "a1", state: "DRAFT", title: "<texto>" }],
      true,
    );
    assert.match(guide, /#editar\/a1/);
    assert.match(guide, /&lt;texto&gt;/);
  } finally {
    w.close();
  }
});

test("Las recomendaciones alternan autores y completan los huecos sin repetir obras", async () => {
  const w = await view("/");
  try {
    const list = ["a", "a", "b", "a", "c"].map((authorId, id) => ({
      work: { id, authorId },
    }));
    assert.deepEqual(
      Array.from(w.variety(list, 3), (r) => r.work.id),
      [0, 2, 4],
    );
    assert.deepEqual(
      Array.from(w.variety(list, 4), (r) => r.work.id),
      [0, 2, 4, 1],
    );
    w.localStorage.setItem("statusdemo1", "Terminado");
    assert(
      !w
        .relatedWorks(works[0])
        .some((x) => x.id === "demo1" || x.id === "demo0"),
    );
  } finally {
    w.close();
  }
});
