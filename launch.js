// Oblique projection of the front, spine and page block.
function face(c, x, y, ux, uy, vx, vy, paint) {
  c.save();
  c.transform(ux, uy, vx, vy, x, y);
  paint();
  c.restore();
}
function book(c, img, w, x, y, width, height) {
  const lean = width * 0.09,
    depth = width * 0.126;
  c.save();
  c.shadowColor = "#150f0de0";
  c.shadowBlur = 50;
  c.shadowOffsetX = 38;
  c.shadowOffsetY = 18;
  c.fillStyle = "#20140f";
  c.beginPath();
  c.ellipse(
    x + width * 0.56,
    y + height + 6,
    width * 0.61,
    18,
    -0.06,
    0,
    Math.PI * 2,
  );
  c.fill();
  c.restore();
  face(c, x - depth, y - depth * 0.47, depth, depth * 0.47, 0, height, () => {
    c.fillStyle = "#18322e";
    c.fillRect(0, 0, 1, 1);
    c.translate(0.36, 0.04);
    c.rotate(Math.PI / 2);
    c.scale(1 / height, 1 / depth);
    c.fillStyle = "#f8d8aa";
    c.font = "bold " + depth * 0.42 + "px Georgia";
    c.fillText(w.title, 0, 0, height * 0.88);
  });
  face(c, x, y, width, -lean, -depth, -depth * 0.47, () => {
    c.fillStyle = "#f1e6c9";
    c.fillRect(0, 0, 1, 1);
    c.fillStyle = "#ae9d8055";
    for (let i = 1; i < 12; i++) c.fillRect(0, i / 12, 1, 0.013);
  });
  face(c, x, y, width, -lean, 0, height, () => {
    c.fillStyle = "#233c38";
    c.fillRect(0, 0, 1, 1);
    if (img) c.drawImage(img, 0, 0, 1, 1);
    else {
      c.save();
      c.scale(0.002, 0.0014);
      c.font = "bold 38px Georgia";
      c.fillStyle = "#fff1d6";
      c.fillText(w.title, 36, 300, 420);
      c.restore();
    }
    const gloss = c.createLinearGradient(0, 0, 1, 0.15);
    for (const [i, t] of [
      [0, "#15100c66"],
      [0.018, "#ffffff55"],
      [0.033, "#15100c44"],
      [0.06, "#ffffff12"],
      [0.72, "#ffffff00"],
      [1, "#00000023"],
    ])
      gloss.addColorStop(i, t);
    c.fillStyle = gloss;
    c.fillRect(0, 0, 1, 1);
  });
}
function scene(c, style, W, H) {
  const wood = style === "desk";
  const wall = c.createLinearGradient(0, 0, W, H);
  wall.addColorStop(0, wood ? "#eedec7" : "#263d37");
  wall.addColorStop(1, wood ? "#998073" : "#090f12");
  c.fillStyle = wall;
  c.fillRect(0, 0, W, H);
  if (!wood) {
    const shelf = document.createElement("canvas");
    shelf.width = W;
    shelf.height = H;
    const layer = shelf.getContext("2d");
    const colors = [
      "#724239",
      "#968155",
      "#344b46",
      "#c09564",
      "#4a3e36",
      "#8d6648",
    ];
    for (let y = -70; y < H * 0.75; y += 210) {
      for (let x = -20, i = 0; x < W; i++) {
        const n = 21 + ((i * 17) % 31),
          h = 116 + ((i * 33) % 79);
        layer.fillStyle = colors[(i * 5 + Math.round(y / 42) + 60) % 6];
        layer.fillRect(x, y + 194 - h, n, h);
        layer.fillStyle = "#ebcc9166";
        layer.fillRect(x, y + 166, n, 6);
        x += n + 4;
      }
      layer.fillStyle = "#211910";
      layer.fillRect(0, y + 194, W, 17);
    }
    c.save();
    c.filter = "blur(4px)";
    c.drawImage(shelf, 0, 0);
    c.restore();
  }
  c.fillStyle = "#966447";
  c.fillRect(0, H * 0.74, W, H * 0.26);
  for (let i = 0; i < 190; i++) {
    c.fillStyle = i % 3 ? "#48261912" : "#f7d19919";
    c.fillRect(
      ((i * 47) % W) - 300,
      H * 0.74 + i * H * 0.0014,
      W * 0.7,
      (i % 4) + 1,
    );
  }
  const shade = c.createLinearGradient(W * 0.24, 0, W * 0.75, 0);
  shade.addColorStop(0, "#10232000");
  shade.addColorStop(1, "#102320ef");
  c.fillStyle = shade;
  c.fillRect(0, 0, W, H);
}
function wrap(c, text, x, y, width, height, start) {
  let rows = [],
    size = start;
  do {
    c.font = "bold " + size + "px Georgia";
    rows = [""];
    for (const word of text.trim().split(/\s+/)) {
      const line = (rows.at(-1) + " " + word).trim();
      if (c.measureText(line).width <= width) rows[rows.length - 1] = line;
      else if (!rows.at(-1)) rows[rows.length - 1] = word;
      else rows.push(word);
    }
    if (rows.length * size * 1.12 <= height || size <= 16) break;
    size -= 2;
  } while (size);
  rows.forEach((line, i) =>
    c.fillText(line, x, y + size * (0.88 + i * 1.12), width),
  );
}
export function poster(canvas, w, img, qr, price, text, format, theme) {
  const wide = format === "facebook",
    mock = ["desk", "library", "model"].includes(format);
  const W = (canvas.width = wide ? 1640 : 1080),
    H = (canvas.height = wide ? 720 : format === "poster" ? 1350 : 1080);
  const c = canvas.getContext("2d");
  const light = theme !== "night" && !["desk", "library"].includes(format);
  const ink = light ? "#172e2c" : "#fff2d7",
    accent = light ? "#9d3624" : "#ffc18e";
  c.fillStyle = light ? "#f6e8ca" : "#16312e";
  c.fillRect(0, 0, W, H);
  if (["desk", "library"].includes(format)) scene(c, format, W, H);
  if (mock) book(c, img, w, 100, 216, 414, 660);
  if (wide) book(c, img, w, 206, 111, 314, 504);
  if (format === "poster") {
    if (img && w.kind !== "Libro") {
      c.save();
      c.beginPath();
      c.rect(65, 142, 950, 504);
      c.clip();
      const scale = Math.max(950 / img.width, 504 / img.height);
      c.drawImage(
        img,
        540 - (img.width * scale) / 2,
        394 - (img.height * scale) / 2,
        img.width * scale,
        img.height * scale,
      );
      c.restore();
    } else book(c, img, w, 392, 172, 296, 453);
  }
  const x = wide ? 620 : mock ? 590 : 66,
    width = wide ? 842 : W - x - 56;
  c.fillStyle = accent;
  c.font = "bold 26px Arial";
  c.fillText("NO PARA TODOS.  /  EDITORIAL", x, wide ? 116 : 78, width);
  const quote = format === "quote";
  const title = quote ? "“" + text.replace(/^[“]|[”]$/g, "") + "”" : text;
  c.fillStyle = ink;
  wrap(
    c,
    title,
    x,
    wide ? 157 : mock ? 200 : quote ? 170 : 714,
    width,
    wide ? 255 : mock ? 423 : quote ? 485 : 282,
    wide ? 84 : mock ? 64 : quote ? 86 : 82,
  );
  c.font = "italic 40px Georgia";
  c.fillText(
    w.author.name,
    x,
    wide ? 475 : mock ? 695 : quote ? 739 : 1060,
    width,
  );
  if (quote) {
    c.font = "28px Georgia";
    c.fillText(w.title, x, 795, width);
  }
  const y = H - (wide ? 172 : 212),
    q = wide ? 136 : 166;
  c.drawImage(qr, W - (wide ? 154 : 54) - q, y, q, q);
  const lineWidth = width - q - 22;
  c.fillStyle = accent;
  c.font = "bold 34px Arial";
  const date = w.launch ? new Date(w.launch) : null;
  const pre = date && date > Date.now();
  c.fillText(
    (pre ? "Preventa · " : w.cents ? "Libro · " : "Leer ") +
      price.toLowerCase().replace("s/", "S/"),
    x,
    y + 53,
    lineWidth,
  );
  c.font = "28px Georgia";
  c.fillStyle = ink;
  c.fillText(
    date
      ? "Lanzamiento · " +
          date.toLocaleDateString("es-PE", {
            dateStyle: "long",
            timeZone: "America/Lima",
          })
      : "Escanea para ver la obra",
    x,
    y + 108,
    lineWidth,
  );
}
export async function pressPack(w, img, qr, price, url, theme, png) {
  const files = {},
    encode = (text) => new TextEncoder().encode(text);
  const bio =
    w.author.name +
    "\n\n" +
    (w.author.bio || "") +
    "\n" +
    [w.author.city, w.author.country, w.author.website]
      .filter(Boolean)
      .join(" · ");
  files["biografia.txt"] = encode(bio);
  files["ficha-de-prensa.txt"] = encode(
    [
      w.title,
      w.author.name,
      w.kind + " · " + w.genre,
      price,
      w.launch
        ? "Lanzamiento · " +
          new Date(w.launch).toLocaleString("es-PE", {
            timeZone: "America/Lima",
          })
        : "",
      w.summary,
      w.coverCredit ? "Portada · " + w.coverCredit : "",
      url,
    ]
      .filter(Boolean)
      .join("\n\n"),
  );
  files["qr.png"] = new Uint8Array(await (await png(qr)).arrayBuffer());
  const canvas = document.createElement("canvas");
  for (const [format, name] of [
    ["poster", "afiche"],
    ["facebook", "facebook"],
    ["desk", "escritorio"],
    ["library", "biblioteca"],
  ]) {
    poster(canvas, w, img, qr, price, w.title, format, theme);
    files[name + ".png"] = new Uint8Array(
      await (await png(canvas)).arrayBuffer(),
    );
  }
  if (img) {
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext("2d").drawImage(img, 0, 0);
    files["portada.png"] = new Uint8Array(
      await (await png(canvas)).arrayBuffer(),
    );
  }
  return files;
}
