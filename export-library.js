import { zipSync, strToU8 } from "fflate";
import TurndownService from "turndown";
const esc = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const formats = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
  ["image/avif", "avif"],
]);
export async function photo(src, request = fetch) {
  const url = new URL(src, location.origin);
  if (
    url.username ||
    url.password ||
    !(
      (url.origin === location.origin &&
        /^\/[\w/-]+\.(png|jpe?g|webp|gif|avif)$/i.test(url.pathname)) ||
      (url.origin === "https://res.cloudinary.com" &&
        /^\/[^/]+\/image\/upload\//.test(url.pathname))
    )
  )
    throw Error("Origen de imagen no admitido");
  const r = await request(url, {
    credentials: "omit",
    redirect: url.origin === location.origin ? "follow" : "error",
    signal: AbortSignal.timeout(15000),
  });
  const ext = formats.get(r.headers.get("content-type")?.split(";")[0]);
  if (!r.ok || !ext || Number(r.headers.get("content-length")) > 10000000)
    throw Error("Imagen no disponible");
  const chunks = [];
  let size = 0;
  for await (const chunk of r.body) {
    size += chunk.length;
    if (size > 10000000) throw Error("Imagen mayor de 10 MB");
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
  return { bytes, ext };
}
export async function exportFiles(
  api,
  filters,
  doc,
  onProgress = () => {},
  load = photo,
) {
  const files = Object.create(null),
    images = new Map(),
    warnings = [],
    index = [];
  const md = new TurndownService({
    headingStyle: "atx",
    codeBlockStyle: "fenced",
  });
  md.keep(["figure", "table", "section"]);
  let cursor = "",
    size = 0,
    entries = 0,
    owner;
  const add = (name, data) => {
    const bytes = typeof data === "string" ? strToU8(data) : data;
    size += bytes.length;
    if (size > 150000000 || entries >= 60000)
      throw Error(
        "El ZIP supera el límite de memoria. Elige un intervalo de fechas más corto.",
      );
    entries++;
    files[name] = bytes;
  };
  async function local(src) {
    if (images.has(src)) return images.get(src);
    let path;
    try {
      const { bytes, ext } = await load(src);
      path = "imagenes/" + (images.size + 1) + "." + ext;
      add(path, bytes);
    } catch (e) {
      if (size > 150000000 || entries >= 60000) throw e;
      warnings.push({ src, error: e.message });
      path = null;
    }
    images.set(src, path);
    return path;
  }
  do {
    const page = await api("export", { ...filters, cursor });
    if (owner && page.owner !== owner)
      throw Error("La sesión cambió. Vuelve a iniciar la exportación.");
    owner = page.owner;
    for (const work of page.works) {
      onProgress(index.length + 1, work.title);
      const { articleHtml, content, author, imported, ...meta } = work;
      const signature = work.penName || author.name;
      const folder =
        "publicaciones/" + String(index.length + 1).padStart(4, "0");
      const article = doc.createElement("template");
      const figure = (src, alt, caption) =>
        src
          ? '<figure><img src="' +
            esc(src) +
            '" alt="' +
            esc(alt) +
            '"><figcaption>' +
            esc(caption) +
            "</figcaption></figure>"
          : "";
      const body =
        articleHtml ||
        content
          .split(/\n{2,}/)
          .map((p) => "<p>" + esc(p).replaceAll("\n", "<br>") + "</p>")
          .join("");
      article.innerHTML =
        "<article><header><h1>" +
        esc(work.title) +
        "</h1><p>" +
        esc(signature) +
        "</p><p>" +
        esc(work.summary) +
        "</p></header>" +
        figure(
          work.cover,
          work.coverAlt,
          [work.coverCaption, work.coverCredit].filter(Boolean).join(" · "),
        ) +
        body +
        work.gallery
          .map((src, i) => figure(src, "Galería " + (i + 1), ""))
          .join("") +
        "</article>";
      const resources = [];
      for (const img of article.content.querySelectorAll("img")) {
        const src = img.getAttribute("src"),
          path = await local(src);
        resources.push({ src, path });
        if (path) img.setAttribute("src", "../../" + path);
        else
          img.replaceWith(
            doc.createTextNode(
              "[Imagen pendiente · " + (img.getAttribute("alt") || src) + "]",
            ),
          );
      }
      for (const a of article.content.querySelectorAll('a[href^="/obra/"]'))
        a.href = new URL(a.getAttribute("href"), doc.location.origin).href;
      add(
        folder + "/index.html",
        '<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>' +
          esc(work.title) +
          "</title><style>body{max-width:44rem;margin:3rem auto;padding:0 1rem;font:19px/1.65 Georgia;overflow-wrap:anywhere}img{max-width:100%}figure{margin:1rem 0}pre{white-space:pre-wrap}</style></head><body>" +
          article.innerHTML +
          "</body></html>",
      );
      add(
        folder + "/texto.md",
        md.turndown(article.content.firstElementChild.cloneNode(true)) + "\n",
      );
      add(
        folder + "/datos.json",
        JSON.stringify(
          { ...meta, signature, imported, resources, content, articleHtml },
          null,
          2,
        ),
      );
      index.push({
        id: work.id,
        title: work.title,
        kind: work.kind,
        state: work.state,
        folder,
      });
    }
    cursor = page.next;
  } while (cursor);
  if (!index.length) throw Error("No hay publicaciones para esta selección.");
  add(
    "indice.json",
    JSON.stringify({ version: 1, works: index, warnings }, null, 2),
  );
  add(
    "index.html",
    '<!doctype html><html lang="es"><meta charset="utf-8"><title>Mi archivo</title><h1>Mi archivo editorial</h1><ol>' +
      index
        .map(
          (w) =>
            '<li><a href="' +
            w.folder +
            '/index.html">' +
            esc(w.title || "Sin título") +
            "</a> · " +
            esc(w.kind) +
            (w.state === "DRAFT" ? " · Borrador" : "") +
            "</li>",
        )
        .join("") +
      "</ol></html>",
  );
  return { bytes: zipSync(files, { level: 1 }), count: index.length, warnings };
}
export function mountExport(root, api) {
  root.innerHTML = `<p>Descarga tus libros y artículos publicados con texto completo, imágenes disponibles y metadatos. El ZIP contendrá HTML, Markdown y JSON. Las fechas corresponden a la creación de la obra, en horario de Perú.</p>
 <form><div class="row"><label>Desde<input type="date" name="from"></label><label>Hasta<input type="date" name="until"></label></div>
 <label><input type="checkbox" name="drafts"> Incluir también mis borradores privados</label><p>El archivo incluye originales de pago y firmas. Guárdalo en un lugar privado. Máximo 150 MB antes de comprimir.</p><button class="btn">Preparar ZIP</button></form><p role="status"></p>`;
  const form = root.querySelector("form"),
    status = root.querySelector('[role="status"]'),
    button = form.querySelector("button");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    event.stopPropagation();
    button.disabled = true;
    status.textContent = "Consultando tu archivo…";
    try {
      const result = await exportFiles(
        api,
        {
          drafts: form.elements.drafts.checked,
          from: form.elements.from.value,
          until: form.elements.until.value,
        },
        document,
        (n, title) => {
          if (!root.isConnected) throw Error("Exportación cancelada");
          status.textContent = "Preparando " + n + " · " + title;
        },
      );
      if (!root.isConnected) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob([result.bytes], { type: "application/zip" }),
      );
      a.download = "no-para-todos.zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      status.textContent =
        result.count +
        " publicaciones. Descomprime el ZIP y abre index.html." +
        (result.warnings.length
          ? " Imágenes pendientes · " +
            result.warnings.length +
            ". Revisa indice.json."
          : "");
    } catch (e) {
      status.textContent = e.message;
    } finally {
      button.disabled = false;
    }
  });
}
