import PDF from "pdfkit";
import sharp from "sharp";
import { openSync } from "fontkit";
import QRCode from "qrcode";
import { zipSync, strToU8 } from "fflate";
import { readFileSync } from "node:fs";
export const collections = {
  originales: ["No Para Todos Originales", "#102f32", "#fff2cf", "#df8652"],
  barrio: ["Literatura de Barrio", "#f7bc46", "#1b2024", "#c33f24"],
  pensamiento: ["Pensamiento Incómodo", "#992519", "#fff3df", "#1e1514"],
  breves: ["Breves", "#f1eee5", "#191919", "#75756e"],
  poesia: ["Territorio Poético", "#392444", "#fbe6d9", "#ef98a1"],
  memoria: ["Memoria Popular", "#593725", "#fff4dc", "#d5a568"],
};
const path = (name) => "node_modules/@fontsource/" + name;
const serif = path("lora/files/lora-latin-400-normal.woff"),
  sans = path("inter/files/inter-latin-600-normal.woff");
const roman = openSync(serif),
  bold = openSync(sans);
const xml = (s) =>
  String(s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export function chapters(text) {
  const rows = [];
  for (const line of text.replaceAll("\r", "").split("\n")) {
    if (/^## +\S/.test(line)) {
      rows.push({ name: line.slice(3).trim().slice(0, 180), body: [] });
      continue;
    }
    if (!line.trim() && !rows.length) continue;
    if (!rows.length) rows.push({ name: "Texto", body: [] });
    rows.at(-1).body.push(line);
  }
  return rows.map((x) => ({ ...x, body: x.body.join("\n").trim() }));
}
export function sample(text) {
  const sections = chapters(text);
  const max = Math.min(4500, Math.floor(text.length * 0.22));
  if (!max) return "";
  const fragment = (s, i, n) => {
    let piece = s.slice(i, i + n);
    if (i && piece.includes(" ")) piece = piece.slice(piece.indexOf(" ") + 1);
    if (i + n < s.length && piece.lastIndexOf(" ") > piece.length * 0.65)
      piece = piece.slice(0, piece.lastIndexOf(" "));
    return piece.trim();
  };
  if (sections.length < 2) return fragment(text, 0, max);
  const portions = sections
    .map((s, i) => {
      const n = Math.floor(
        max *
          (i === 0
            ? 0.36
            : i === 1
              ? 0.32
              : 0.32 / Math.max(1, sections.length - 2)),
      );
      const from = i < 2 ? 0 : Math.floor(s.body.length * 0.4);
      return fragment(s.body, from, n);
    })
    .filter(Boolean);
  return portions.join("\n---\n").slice(0, max) || text.slice(0, max);
}
function label(text, x, y, width, height, size, color, font = roman) {
  // Use embedded glyph outlines, independent of the fonts installed on Render.
  const words = text.trim().split(/\s+/);
  let lines;
  const measure = (t) => (font.layout(t).advanceWidth * size) / font.unitsPerEm;
  do {
    lines = [""];
    for (const word of words) {
      const line = (lines.at(-1) + " " + word).trim();
      if (measure(line) <= width) lines[lines.length - 1] = line;
      else if (measure(word) <= width) lines.push(word);
      else
        for (const c of word) {
          if (measure(lines.at(-1) + c) > width) lines.push("");
          lines[lines.length - 1] += c;
        }
    }
    if (lines.length * size * 1.22 <= height) break;
    size -= 2;
  } while (size >= 18);
  const scale = size / font.unitsPerEm;
  return lines
    .slice(0, Math.floor(height / (size * 1.22)))
    .map((line, i) => {
      const run = font.layout(line);
      let left = x;
      return run.glyphs
        .map((g, j) => {
          const p = run.positions[j],
            s =
              '<path fill="' +
              color +
              '" transform="translate(' +
              (left + p.xOffset * scale) +
              " " +
              (y + size * (1 + 1.22 * i) - p.yOffset * scale) +
              ") scale(" +
              scale +
              " " +
              -scale +
              ')" d="' +
              g.path.toSVG() +
              '"/>';
          left += p.xAdvance * scale;
          return s;
        })
        .join("");
    })
    .join("");
}
export async function jacket(e, link, back = false) {
  const { work: w, collection: k } = e;
  const [name, bg, ink, accent] = collections[k];
  const motifs = {
    originales:
      '<circle cx="500" cy="1020" r="220"/><path fill="' +
      bg +
      '" d="M0 980H1000V1005H0Z"/>',
    barrio:
      '<path d="M0 1270V996H133V830H288V1030H395V910H610V780H740V994H870V868H1000V1270Z"/>',
    pensamiento: '<path d="M0 1180L1000 770V1010L0 1270Z"/>',
    breves:
      '<rect x="84" y="998" width="830" height="12"/><circle cx="500" cy="1004" r="78"/>',
    poesia: Array.from(
      { length: 8 },
      (_, i) =>
        '<ellipse fill="none" stroke="' +
        accent +
        '" stroke-width="8" cx="500" cy="1010" rx="260" ry="88" transform="rotate(' +
        i * 22.5 +
        ' 500 1010)"/>',
    ).join(""),
    memoria:
      '<path d="M0 1220L270 900L400 1040L660 760L1000 1150V1270H0Z"/><circle cx="270" cy="828" r="64"/>',
  };
  let svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1500"><rect width="1000" height="1500" fill="' +
    bg +
    '"/><rect x="80" y="143" width="840" height="4" fill="' +
    ink +
    '"/>' +
    label(name.toUpperCase(), 80, 66, 840, 60, 30, ink, bold);
  const layers = [];
  if (!back) {
    svg += label(
      w.title,
      80,
      196,
      840,
      534,
      114,
      ink,
      ["barrio", "pensamiento", "breves"].includes(k) ? bold : roman,
    );
    if (e.art)
      layers.push({
        input: await sharp(Buffer.from(e.art))
          .resize(840, 500)
          .png()
          .toBuffer(),
        top: 760,
        left: 80,
      });
    else svg += '<g fill="' + accent + '">' + motifs[k] + "</g>";
    svg += label(e.authorName, 80, 1320, 840, 120, 50, ink, bold);
  } else {
    svg += label(w.summary.slice(0, 650), 80, 214, 840, 810, 48, ink);
    svg +=
      label("NO PARA TODOS.", 80, 1130, 500, 120, 48, ink, bold) +
      label(
        w.cents
          ? "PDF + EPUB · S/ " + (w.cents / 100).toFixed(2)
          : "Lectura gratuita",
        80,
        1280,
        510,
        100,
        32,
        ink,
        bold,
      );
    layers.push({
      input: await QRCode.toBuffer(link, { width: 290, margin: 4 }),
      top: 1110,
      left: 630,
    });
  }
  return sharp(Buffer.from(svg + "</svg>"))
    .composite(layers)
    .jpeg({ quality: 90 })
    .toBuffer();
}
function pages(e) {
  const front = [
    {
      name: "Créditos",
      body: [
        e.authorName,
        collections[e.collection][0],
        e.credits,
        "Editorial No Para Todos",
      ]
        .filter(Boolean)
        .join("\n"),
    },
    { name: "Derechos", body: e.rights || "© " + e.authorName },
  ];
  if (e.dedication) front.push({ name: "Dedicatoria", body: e.dedication });
  return [
    ...front,
    ...chapters(e.manuscript),
    { name: "Sobre el autor", body: e.biography || e.authorName },
  ];
}
export async function pdf(e, link, mode = "pdf") {
  const w = e.work;
  const [name, bg] = collections[e.collection];
  const parts =
    mode === "sample"
      ? [{ name: "Muestra gratuita", body: w.content }]
      : mode === "sheet"
        ? [
            {
              name: "Ficha comercial",
              body: [
                w.title,
                e.authorName,
                name,
                w.genre,
                w.cents ? "S/ " + (w.cents / 100).toFixed(2) : "Gratis",
                "PDF y EPUB",
                w.summary,
                link,
              ].join("\n\n"),
            },
          ]
        : pages(e);
  const doc = new PDF({
    size: [400, 600],
    margin: 44,
    autoFirstPage: false,
    bufferPages: true,
    info: { Title: w.title, Author: e.authorName },
  });
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    doc.on("data", (b) => chunks.push(b));
    doc.once("end", () => resolve(Buffer.concat(chunks)));
    doc.once("error", reject);
  });
  doc.registerFont("body", readFileSync(serif));
  doc.registerFont("heading", readFileSync(sans));
  doc.addPage().image(await jacket(e, link), 0, 0, { width: 400, height: 600 });
  const heading = (t) =>
    doc
      .font("heading")
      .fontSize(19)
      .fillColor(bg === "#f1eee5" || bg === "#f7bc46" ? "#292421" : bg)
      .text(t)
      .moveDown();
  if (mode === "pdf") {
    doc.addPage();
    heading("Índice");
    parts.forEach((p, i) =>
      doc
        .font("body")
        .fontSize(11)
        .fillColor("#222")
        .text(p.name, { goTo: "part" + i, lineGap: 4 }),
    );
  }
  parts.forEach((p, i) => {
    doc.addPage();
    doc.addNamedDestination("part" + i);
    doc.outline.addItem(p.name);
    heading(p.name);
    doc
      .font("body")
      .fillColor("#292421")
      .fontSize(11.5)
      .text(p.body, { lineGap: 4, paragraphGap: 4 });
  });
  doc
    .addPage()
    .image(await jacket(e, link, true), 0, 0, { width: 400, height: 600 })
    .link(0, 0, 400, 600, link);
  const { count } = doc.bufferedPageRange();
  for (let page = 1; page < count - 1; page++) {
    doc.switchToPage(page);
    doc
      .font("heading")
      .fillColor("#675f58")
      .fontSize(9)
      .text(String(page), 193, 570, { lineBreak: false });
  }
  doc.end();
  return done;
}
export async function epub(e, link) {
  const parts = pages(e),
    title = xml(e.work.title);
  const files = { mimetype: [strToU8("application/epub+zip"), { level: 0 }] };
  const put = (path, s) => (files[path] = strToU8(s));
  put(
    "META-INF/container.xml",
    '<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
  );
  const page = (t, b) =>
    '<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="es" lang="es"><head><title>' +
    t +
    '</title><link href="style.css" rel="stylesheet" type="text/css"/></head><body>' +
    b +
    "</body></html>";
  put(
    "style.css",
    "body{margin:5%;line-height:1.55;font-family:serif}h1{font: bold 1.6em sans-serif;border-bottom:0.1em solid " +
      collections[e.collection][3] +
      ";padding-bottom:.6em}img{width:100%;height:auto}p{white-space:pre-wrap}li{margin:.6em 0}",
  );
  for (const key of ["cover", "back"]) {
    files[key + ".jpg"] = await jacket(e, link, key === "back");
    put(
      key + ".xhtml",
      page(
        title,
        '<div><img src="' +
          key +
          '.jpg" alt="' +
          (key === "cover" ? "Portada" : "Contraportada") +
          " de " +
          title +
          '"/></div>' +
          (key === "back"
            ? '<p><a href="' + xml(link) + '">Visitar la editorial</a></p>'
            : ""),
      ),
    );
  }
  put(
    "nav.xhtml",
    page(
      "Índice",
      '<nav epub:type="toc"><h1>Índice</h1><ol>' +
        parts
          .map(
            (p, i) =>
              '<li><a href="p' + i + '.xhtml">' + xml(p.name) + "</a></li>",
          )
          .join("") +
        "</ol></nav>",
    ),
  );
  parts.forEach((p, i) =>
    put(
      "p" + i + ".xhtml",
      page(
        xml(p.name),
        "<h1>" +
          xml(p.name) +
          "</h1>" +
          p.body
            .split(/\n+/)
            .map((t) => "<p>" + xml(t) + "</p>")
            .join(""),
      ),
    ),
  );
  const ids = ["cover", "nav", ...parts.map((_, i) => "p" + i), "back"];
  put(
    "book.opf",
    `<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="uid">${xml(link)}</dc:identifier><dc:title>${title}</dc:title><dc:language>es</dc:language><dc:creator>${xml(e.authorName)}</dc:creator><dc:publisher>No Para Todos</dc:publisher><dc:rights>${xml(e.rights || "© " + e.authorName)}</dc:rights><meta property="dcterms:modified">${new Date(e.updated).toISOString().slice(0, 19)}Z</meta></metadata><manifest><item id="css" href="style.css" media-type="text/css"/><item id="frontImg" href="cover.jpg" media-type="image/jpeg" properties="cover-image"/><item id="backImg" href="back.jpg" media-type="image/jpeg"/>${ids.map((id) => '<item id="' + id + '" href="' + id + '.xhtml" media-type="application/xhtml+xml"' + (id === "nav" ? ' properties="nav"' : "") + "/>").join("")}</manifest><spine>${ids.map((id) => '<itemref idref="' + id + '"/>').join("")}</spine></package>`,
  );
  return Buffer.from(zipSync(files));
}
