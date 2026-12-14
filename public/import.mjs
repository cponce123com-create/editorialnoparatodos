function xml(source) {
  if (/<!ENTITY/i.test(source)) throw Error("XML no compatible");
  const doc = new DOMParser().parseFromString(source, "application/xml");
  if (doc.querySelector("parsererror")) throw Error("Estructura EPUB inválida");
  return doc;
}
export async function epub(data) {
  const { unzipSync, strFromU8 } = await import("/vendor/zip.mjs");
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
  for (const node of opf.querySelectorAll("itemref")) {
    const href = paths.get(node.getAttribute("idref"));
    if (!href) continue;
    const name = decodeURIComponent(
      new URL(href, "https://epub.invalid/" + root).pathname.slice(1),
    );
    if (!files[name]) continue;
    const body = get(name).querySelector("body");
    if (!body) continue;
    body.querySelectorAll("script,style,svg,nav").forEach((x) => x.remove());
    const text =
      [...body.querySelectorAll("h1,h2,h3,h4,p,li")]
        .map((x) => x.textContent.trim())
        .join("\n\n") || body.textContent;
    if (text.trim()) chapters.push(text.trim());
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
