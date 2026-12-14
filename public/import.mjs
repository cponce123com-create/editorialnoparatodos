function xml(source) {
  if (/<!ENTITY/i.test(source)) throw Error("XML no compatible");
  const doc = new DOMParser().parseFromString(source, "application/xml");
  if (doc.querySelector("parsererror")) throw Error("Estructura EPUB inválida");
  return doc;
}
export async function epub(data, manuscript = false, zip = null) {
  const { unzipSync, strFromU8 } = zip || (await import("/vendor/zip.mjs"));
  let total = 0,
    n = 0;
  const files = unzipSync(data, {
    filter: (file) => {
      if (!/\.(xml|opf|xhtml|html|htm)$/i.test(file.name)) return false;
      if (++n > 500 || (total += file.originalSize) > 12000000)
        throw Error("EPUB demasiado extenso");
      return true;
    },
  });
  const get = (name) => xml(strFromU8(files[name]));
  const root = get("META-INF/container.xml")
    .querySelector("rootfile")
    .getAttribute("full-path");
  const opf = get(root),
    paths = new Map(
      [...opf.querySelectorAll("item")].map((el) => [
        el.id,
        el.getAttribute("href"),
      ]),
    );
  const chapters = [];
  let length = 0;
  for (const node of opf.querySelectorAll("itemref")) {
    if (manuscript && node.getAttribute("linear") === "no") continue;
    const href = paths.get(node.getAttribute("idref"));
    if (!href) {
      if (manuscript)
        throw Error("Falta un capítulo del EPUB. Exporta otra copia.");
      continue;
    }
    const name = decodeURIComponent(
      new URL(href, "https://epub.invalid/" + root).pathname.slice(1),
    );
    if (!files[name]) {
      if (manuscript)
        throw Error("Falta un capítulo del EPUB. Exporta otra copia.");
      continue;
    }
    const body = get(name).querySelector("body");
    if (!body) {
      if (manuscript)
        throw Error("Falta un capítulo del EPUB. Exporta otra copia.");
      continue;
    }
    body.querySelectorAll("script,style,svg,nav").forEach((x) => x.remove());
    const heading =
      body.querySelector(".chapter-title") ||
      (body.firstElementChild?.matches("h1,h2") && body.firstElementChild);
    const nameTitle = (
      heading || body.ownerDocument.querySelector("title")
    )?.textContent
      .trim()
      .replace(/\s+/g, " ");
    if (manuscript && heading) heading.remove();
    const text =
      [...body.querySelectorAll("h1,h2,h3,h4,p,li")]
        .map((x) => x.textContent.trim())
        .join("\n\n") || body.textContent;
    if (manuscript && !text.trim() && heading)
      throw Error("Capítulo sin texto: " + nameTitle + ". Revisa el original.");
    if (text.trim()) {
      const part = manuscript
        ? "## " +
          (nameTitle || "Capítulo " + (chapters.length + 1)) +
          "\n" +
          text.trim()
        : text.trim();
      length += part.length;
      if (length > (manuscript ? 80000 : 12000000))
        throw Error("El texto del EPUB excede el límite.");
      chapters.push(part);
    }
  }
  if (manuscript) {
    const meta = (k) =>
      opf.getElementsByTagNameNS("*", k)[0]?.textContent.trim() || "";
    return { title: meta("title"), author: meta("creator"), chapters };
  }
  return chapters;
}
export async function pdf(data) {
  const lib = await import("/vendor/pdf.mjs");
  lib.GlobalWorkerOptions.workerSrc = "/vendor/pdf.worker.mjs";
  const task = lib.getDocument({
    data,
    isEvalSupported: false,
    enableXfa: false,
  });
  task.onPassword = () => task.destroy();
  try {
    const doc = await task.promise;
    if (doc.numPages > 600) throw Error("Máximo 600 páginas");
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i),
        content = await page.getTextContent();
      const text = content.items
        .map((x) => (x.str || "") + (x.hasEOL ? "\n" : " "))
        .join("")
        .trim();
      if (text) pages.push(text);
      page.cleanup();
    }
    return pages;
  } finally {
    await task.destroy();
  }
}
export function sample(parts) {
  const chapters = [];
  for (const part of parts) {
    const chunks = part.split(
      /(?=^(?:cap[ií]tulo|pr[oó]logo|introducci[oó]n)\b)/gim,
    );
    for (const text of chunks) {
      if (
        !chapters.length ||
        /^(cap[ií]tulo|pr[oó]logo|introducci[oó]n)\b/i.test(text)
      )
        chapters.push([]);
      chapters.at(-1).push(...text.split(/\s+/).filter(Boolean));
    }
  }
  let left = Math.min(4500, Math.floor(chapters.flat().length * 0.15));
  const quota = Math.floor(left / Math.min(chapters.length, 24));
  return chapters
    .slice(0, 24)
    .map((words, i) => {
      const prologue = /^pr[oó]logo/i.test(words[0]);
      const length = Math.min(
        left,
        prologue
          ? words.length
          : Math.min(Math.floor(words.length * 0.4), quota, 400),
      );
      const start =
        i < 2 || prologue
          ? 0
          : Math.floor(Math.random() * Math.max(1, words.length - length));
      left -= length;
      return words.slice(start, start + length).join(" ");
    })
    .filter(Boolean)
    .join("\n---\n");
}
