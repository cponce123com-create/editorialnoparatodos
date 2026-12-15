import { unzipSync, zipSync, strFromU8 } from "fflate";
import Papa from "papaparse";
import { marked } from "marked";
import { unpack, analyze, parsePost, fingerprint } from "./medium-parser.js";
function plain(doc, html) {
  const tree = doc.createElement("template");
  tree.innerHTML = html;
  return tree.content.textContent.trim();
}
function substack(files) {
  const path = Object.keys(files).find((k) => /(^|\/)posts\.csv$/i.test(k));
  if (!path) return null;
  const result = Papa.parse(strFromU8(files[path]), {
    header: true,
    skipEmptyLines: "greedy",
    delimiter: ",",
    transformHeader: (s) => s.trim(),
  });
  if (
    !result.meta.fields?.includes("post_id") ||
    result.errors.some((x) => x.type === "Quotes")
  )
    throw Error("No se pudo interpretar posts.csv de Substack.");
  const map = new Map();
  for (const row of result.data) {
    if (!row.post_id) continue;
    const meta = {
      title: row.title?.trim(),
      summary: row.subtitle?.trim(),
      date: row.post_date,
      url: row.canonical_url || row.post_url,
      draft: row.is_published
        ? !/^(true|1|yes)$/i.test(row.is_published)
        : !row.post_date,
    };
    map.set(row.post_id, meta);
    if (/^\d+\./.test(row.post_id)) map.set(row.post_id.split(".")[0], meta);
  }
  return map;
}
function xmlArticles(data, doc) {
  const source = strFromU8(data);
  if (/<!DOCTYPE|<!ENTITY/i.test(source))
    throw Error("El XML contiene declaraciones no admitidas.");
  const xml = new doc.defaultView.DOMParser().parseFromString(
    source,
    "application/xml",
  );
  if (xml.querySelector("parsererror") || !xml.querySelector("rss > channel"))
    throw Error("Elige una exportación XML WXR de WordPress.");
  const get = (node, key) =>
    node.getElementsByTagName(key)[0]?.textContent.trim() || "";
  const items = [...xml.getElementsByTagName("item")],
    attachments = new Map(),
    entries = [];
  for (const item of items) {
    if (get(item, "wp:post_type") === "attachment")
      attachments.set(get(item, "wp:post_id"), get(item, "wp:attachment_url"));
  }
  for (const item of items) {
    if (
      get(item, "wp:post_type") !== "post" ||
      ["trash", "auto-draft", "inherit"].includes(get(item, "wp:status"))
    )
      continue;
    const url = get(item, "link"),
      date = get(item, "wp:post_date_gmt");
    const thumbnail = [...item.getElementsByTagName("wp:postmeta")].find(
      (m) => get(m, "wp:meta_key") === "_thumbnail_id",
    );
    const id = get(item, "wp:post_id"),
      site = get(xml, "wp:base_site_url") || get(xml, "link");
    entries.push({
      title: get(item, "title") || "Entrada sin título",
      html: get(item, "content:encoded"),
      summary: plain(doc, get(item, "excerpt:encoded")),
      date:
        date && !date.startsWith("0000")
          ? date.replace(" ", "T") + "Z"
          : get(item, "pubDate"),
      url,
      identity:
        "wordpress:" +
        (site && id
          ? site + "#" + id
          : get(item, "guid") || url || get(item, "content:encoded")),
      cover: thumbnail && attachments.get(get(thumbnail, "wp:meta_value")),
      draft: get(item, "wp:status") !== "publish",
      labels: [...item.getElementsByTagName("category")]
        .map((n) => n.textContent.trim())
        .filter(Boolean),
    });
    if (entries.length > 250)
      throw Error("Exporta hasta 250 entradas de WordPress por lote.");
  }
  return entries;
}
function safeDocx(data) {
  let total = 0,
    count = 0;
  const files = unzipSync(data, {
    filter({ name, size, originalSize }) {
      if (
        ++count > 2000 ||
        name.includes("\\") ||
        name.split("/").includes("..") ||
        name.startsWith("/") ||
        (total += Math.max(size, originalSize)) > 30000000
      )
        throw Error(
          "Documento Word demasiado grande o con rutas no admitidas.",
        );
      return /\.(xml|rels|png|jpe?g|webp)$/i.test(name);
    },
  });
  if (!files["word/document.xml"])
    throw Error("El documento no contiene el texto principal de Word.");
  return zipSync(files, { level: 0 });
}
export async function importFile(data, name, doc, readWord) {
  if (data.length > 50000000) throw Error("El archivo supera 50 MB.");
  const ext = name.split(".").pop().toLowerCase();
  if (ext === "zip") {
    const files = unpack(data, true),
      records = substack(files);
    const result = await analyze(data, doc, files, records);
    return { ...result, platform: records ? "Substack" : "Medium" };
  }
  const archive = await fingerprint(data),
    posts = [],
    errors = [],
    seen = new Set();
  let entries, platform;
  if (ext === "xml" || ext === "wxr") {
    platform = "WordPress";
    entries = xmlArticles(data, doc);
  } else if (["docx", "md", "markdown"].includes(ext)) {
    if (ext !== "docx" && data.length > 1000000)
      throw Error("Markdown admite hasta 1 MB.");
    platform = ext === "docx" ? "Word" : "Markdown";
    const result =
      ext === "docx"
        ? await readWord(safeDocx(data))
        : { html: marked.parse(strFromU8(data)) };
    const tree = doc.createElement("template");
    tree.innerHTML = result.html;
    const title =
      tree.content.querySelector("h1")?.textContent.trim() ||
      name.replace(/\.[^.]+$/, "");
    entries = [
      { ...result, title, identity: platform + ":" + archive, draft: true },
    ];
  } else throw Error("Selecciona ZIP, XML, WXR, DOCX o Markdown.");
  for (const meta of entries) {
    try {
      const post = parsePost(doc, "", meta.html, meta);
      post.source = await fingerprint(meta.identity);
      if (seen.has(post.source)) throw Error("Entrada repetida");
      seen.add(post.source);
      if (meta.labels) post.labels = meta.labels;
      if (meta.warnings) post.warnings.push(...meta.warnings);
      for (const img of post.images) img.file = meta.images?.get(img.src);
      if (meta.cover) {
        post.coverIndex = post.images.findIndex(
          (img) => img.src === meta.cover,
        );
        if (post.coverIndex < 0) {
          post.coverIndex = post.images.length;
          post.images.push({
            src: meta.cover,
            alt: "",
            caption: "",
            credit: "",
            onlyCover: true,
          });
        }
      }
      posts.push(post);
    } catch (e) {
      errors.push(meta.title + " · " + e.message);
    }
  }
  if (!posts.length)
    throw Error(errors[0] || "No hay entradas compatibles en este archivo.");
  return { posts, errors, archive, platform };
}
