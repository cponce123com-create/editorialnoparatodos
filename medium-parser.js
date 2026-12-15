import { unzipSync, strFromU8 } from "fflate";
import { youtubeURL } from "./media.js";
export const escapeText = (s) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export async function fingerprint(data) {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest(
        "SHA-256",
        typeof data === "string" ? new TextEncoder().encode(data) : data,
      ),
    ),
  ]
    .map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
const postPath = /(^|\/)posts\/[^/]+\.html?$/i;
export function unpack(data, substack = false) {
  if (data.length > 50000000) throw Error("El ZIP supera 50 MB.");
  let total = 0,
    count = 0,
    posts = 0;
  const seen = new Set();
  return unzipSync(data, {
    filter({ name, originalSize, size }) {
      if (
        ++count > 5000 ||
        name.length > 512 ||
        name.startsWith("/") ||
        name.includes("\\") ||
        name.split("/").includes("..")
      )
        throw Error("ZIP con demasiados archivos o rutas inválidas.");
      if (name.startsWith("__MACOSX/")) return false;
      const post = postPath.test(name);
      const csv = substack && /(^|\/)posts\.csv$/i.test(name);
      if (!post && !csv && !/\.(jpe?g|png|webp)$/i.test(name)) return false;
      total += Math.max(size, originalSize);
      if (
        seen.has(name) ||
        total > 60000000 ||
        originalSize > (post ? 1000000 : 5000000) ||
        (post && ++posts > 250)
      )
        throw Error(
          "Revisa el ZIP. Máximo 250 artículos, 1 MB por HTML, 5 MB por foto y 60 MB extraídos. No se admiten rutas repetidas.",
        );
      seen.add(name);
      return true;
    },
  });
}
const text = (node) => node?.textContent.trim() || "";
const safe = (v) => {
  try {
    const u = new URL(v);
    return ["http:", "https:"].includes(u.protocol) &&
      !u.username &&
      !u.password
      ? u.href
      : "";
  } catch {
    return "";
  }
};
const tags = new Set(
  "p strong em u s blockquote h2 h3 ul ol li a hr br code pre table tr th td tbody thead sup".split(
    " ",
  ),
);
export function parsePost(doc, path, html, meta = {}) {
  // El contenido de template permanece inerte. Solo se serializan etiquetas permitidas.
  const t = doc.createElement("template");
  t.innerHTML = html;
  const root = t.content;
  root
    .querySelectorAll("script,style,noscript,svg,object,embed,form,template")
    .forEach((n) => n.remove());
  const body =
    root.querySelector(".e-content") || root.querySelector("article") || root;
  const title =
    meta.title ||
    text(root.querySelector(".p-name,header h1")) ||
    text(body.querySelector("h1,h3")) ||
    text(root.querySelector("title"));
  const summary =
    meta.summary ||
    text(root.querySelector(".p-summary")) ||
    text(body.querySelector(".graf--subtitle"));
  const date =
    meta.date ||
    root.querySelector(".dt-published,time")?.getAttribute("datetime") ||
    path
      .split("/")
      .pop()
      .match(/^\d{4}-\d\d-\d\d/)?.[0];
  const originalDate =
    date && Number.isFinite(Date.parse(date))
      ? new Date(date).toISOString()
      : null;
  const originalUrl = safe(
    meta.url ||
      root
        .querySelector("a.p-canonical,link[rel=canonical],footer a.u-url")
        ?.getAttribute("href"),
  ).replace(/^http:/, "https:");
  const id =
    originalUrl.split(/[?#]/)[0].match(/[-/]([a-f0-9]{12})\/?$/i)?.[1] ||
    path.match(/[-_]([a-f0-9]{12})\.html?$/i)?.[1];
  const images = [],
    warnings = [];
  const labels = [...root.querySelectorAll(".p-category,a[rel=tag]")]
    .map(text)
    .filter(Boolean);
  body.querySelectorAll("header,footer,.p-summary").forEach((n) => n.remove());
  const first = body.querySelector("h1,h3,.graf--title");
  if (first && text(first) === title) first.remove();
  const subtitle = body.querySelector(".graf--subtitle,h4");
  if (subtitle && text(subtitle) === summary) subtitle.remove();
  const esc = escapeText;
  function walk(el, depth = 0) {
    if (depth > 48) throw Error("Artículo con demasiados niveles");
    if (el.nodeType === 3) return esc(el.textContent);
    if (el.nodeType !== 1 && el !== body) return "";
    let tag = el.localName;
    if (tag === "img" || (tag === "figure" && el.querySelector("img"))) {
      const caption = el.querySelector("figcaption")?.cloneNode(true);
      const credit = text(caption?.querySelector("small,.credit"));
      caption?.querySelector("small,.credit")?.remove();
      return (tag === "img" ? [el] : [...el.querySelectorAll("img")])
        .map((img) => {
          const src =
            img.getAttribute("data-src") || img.getAttribute("src") || "";
          images.push({
            src,
            alt: (img.getAttribute("alt") || "").trim().slice(0, 300),
            caption: text(caption).slice(0, 300),
            credit: credit.slice(0, 180),
          });
          return "<medium-image-" + (images.length - 1) + ">";
        })
        .join("");
    }
    if (tag === "iframe" || (tag === "figure" && el.querySelector("iframe"))) {
      const url = safe(
        (tag === "iframe" ? el : el.querySelector("iframe")).getAttribute(
          "src",
        ),
      );
      const video = youtubeURL(url);
      if (video)
        return (
          '<section data-block="video"><a href="' +
          esc(video) +
          '">YouTube</a></section>'
        );
      warnings.push("Revisar contenido incrustado");
      return url
        ? '<p><a href="' + esc(url) + '">Contenido externo</a></p>'
        : "";
    }
    const content = Array.from(el.childNodes, (n) => walk(n, depth + 1)).join(
      "",
    );
    if (tag === "a") {
      const href = safe(el.getAttribute("href"));
      return href && !content.includes("<medium-image-")
        ? '<a href="' + esc(href) + '">' + content + "</a>"
        : content;
    }
    tag =
      {
        b: "strong",
        i: "em",
        h1: "h2",
        h4: "h3",
        h5: "h3",
        h6: "h3",
        del: "s",
      }[tag] || tag;
    if (tag === "hr" || tag === "br") return "<" + tag + ">";
    return tags.has(tag)
      ? "<" + tag + ">" + content + "</" + tag + ">"
      : content;
  }
  const markup = walk(body);
  if (!title || !markup.trim() || images.length > 50)
    throw Error("Falta título o contenido, o hay más de 50 imágenes.");
  if (title.length > 120 || summary.length > 1500)
    warnings.push("Título o bajada recortados al límite del editor");
  return {
    title: title.slice(0, 120),
    summary: summary.slice(0, 1500),
    markup,
    images,
    originalUrl,
    originalDate,
    identity:
      id?.toLowerCase() ||
      originalUrl ||
      JSON.stringify([title, markup, images]),
    labels,
    warnings,
    draft:
      meta.draft ??
      (/draft/i.test(path.split("/").pop().split("_")[0]) || !originalDate),
  };
}
export async function analyze(data, doc, files = unpack(data), substack) {
  const posts = [],
    errors = [],
    seen = new Set();
  for (const [path, bytes] of Object.entries(files)) {
    if (!postPath.test(path)) continue;
    try {
      const name = path
        .split("/")
        .pop()
        .replace(/\.html?$/i, "");
      const meta = substack?.get(name) || substack?.get(name.split(".")[0]);
      const post = parsePost(doc, path, strFromU8(bytes), meta);
      if (substack && !meta)
        post.warnings.push(
          "Sin ficha en posts.csv. Revisa el título y la fecha.",
        );
      post.source = await fingerprint(
        substack
          ? "substack:" + (/^\d+\./.test(name) ? name.split(".")[0] : name)
          : post.identity,
      );
      if (seen.has(post.source))
        throw Error("Artículo repetido dentro del ZIP");
      seen.add(post.source);
      for (const img of post.images) {
        if (!img.src || /^(https?:|\/\/)/i.test(img.src)) continue;
        try {
          const local = new URL(img.src, "https://zip.invalid/" + path);
          const key = decodeURIComponent(local.pathname.slice(1));
          if (
            local.origin === "https://zip.invalid" &&
            /\.(jpe?g|png|webp)$/i.test(key)
          )
            img.file = files[key];
        } catch {}
      }
      posts.push(post);
    } catch (e) {
      errors.push(path + " · " + e.message);
    }
  }
  if (!posts.length)
    throw Error(
      errors[0] ||
        "No se encontraron artículos HTML en la carpeta posts del ZIP de Medium.",
    );
  return { posts, errors, archive: await fingerprint(data) };
}
export function renderPost(post, urls) {
  return post.markup.replace(/<medium-image-(\d+)>/g, (_, i) => {
    const { alt, caption, credit } = post.images[i],
      esc = escapeText;
    if (!urls[i])
      return (
        "<p>" +
        esc(
          ["[Imagen " + (+i + 1) + " pendiente]", alt, caption, credit]
            .filter(Boolean)
            .join(" · "),
        ) +
        "</p>"
      );
    return (
      '<figure><img src="' +
      esc(urls[i]) +
      '" alt="' +
      esc(alt) +
      '"><figcaption>' +
      esc(caption) +
      "<small>" +
      esc(credit) +
      "</small></figcaption></figure>"
    );
  });
}
