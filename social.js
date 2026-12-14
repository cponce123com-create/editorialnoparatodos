import { poster, pressPack } from "./launch.js";
import QRCode from "qrcode";
import { zipSync } from "fflate";

function lines(ctx, text, width) {
  const rows = [""];
  for (const word of text.trim().split(/\s+/)) {
    const next = (rows.at(-1) + " " + word).trim();
    if (ctx.measureText(next).width <= width) rows[rows.length - 1] = next;
    else if (ctx.measureText(word).width <= width) rows.push(word);
    else
      for (const char of word) {
        if (ctx.measureText(rows.at(-1) + char).width > width) rows.push("");
        rows[rows.length - 1] += char;
      }
  }
  return rows;
}
function fit(ctx, text, y, height, max) {
  let rows,
    size = max;
  do {
    ctx.font = "bold " + size + "px Georgia,serif";
    rows = lines(ctx, text, 936);
    if (rows.length * size * 1.1 <= height) break;
    size -= 2;
  } while (size > 22);
  rows.forEach((row, i) =>
    ctx.fillText(row, 72, y + size * (0.9 + 1.1 * i), 936),
  );
}
function draw(canvas, w, img, qr, price, quote, format, theme, slide) {
  canvas.width = 1080;
  if (!slide && !["post", "story"].includes(format))
    return poster(canvas, w, img, qr, price, quote, format, theme);
  const h = (canvas.height = format === "story" ? 1920 : 1080);
  const ctx = canvas.getContext("2d");
  const [bg, ink, accent] =
    theme === "night"
      ? ["#162d36", "#fff4da", "#ff9a77"]
      : ["#fcf2db", "#182d30", "#a03225"];
  const top = h === 1080 ? 0 : 126,
    bottom = h - top;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, h);
  ctx.fillStyle = accent;
  ctx.font = "bold 30px Arial";
  ctx.fillText("NO PARA TODOS.   /   EDITORIAL", 72, top + 78);
  ctx.textAlign = "right";
  ctx.fillText(
    slide ? "0" + slide + " / 03" : w.kind.toUpperCase(),
    1008,
    top + 78,
    315,
  );
  ctx.textAlign = "left";
  ctx.fillRect(72, top + 108, 936, 4);
  const book = w.kind === "Libro";
  const art = slide !== 2 && img;
  const height = art ? (h === 1080 ? 380 : 752) : 0;
  if (art) {
    const scale = (book ? Math.min : Math.max)(
      936 / img.width,
      height / img.height,
    );
    const width = img.width * scale,
      ih = img.height * scale;
    ctx.save();
    ctx.fillStyle = ink;
    ctx.fillRect(72, top + 146, 936, height);
    ctx.beginPath();
    ctx.rect(72, top + 146, 936, height);
    ctx.clip();
    ctx.drawImage(
      img,
      540 - width / 2,
      top + 146 + (height - ih) / 2,
      width,
      ih,
    );
    ctx.restore();
  }
  ctx.fillStyle = ink;
  const y = top + 166 + height;
  const text =
    slide === 1
      ? w.title
      : slide === 3
        ? book
          ? "Descubre el libro"
          : "Lee la publicación completa"
        : quote || w.title;
  fit(ctx, text, y, bottom - 330 - y, art ? 84 : 106);
  ctx.font = "italic 36px Georgia";
  ctx.fillText(w.author.name, 72, bottom - 263, 900);
  ctx.fillStyle = accent;
  ctx.fillRect(72, bottom - 215, 936, 4);
  ctx.font = "bold 38px Arial";
  ctx.fillText(
    book ? "Ver libro · " + price : "Leer gratis",
    72,
    bottom - 132,
    695,
  );
  ctx.fillStyle = ink;
  ctx.font = "32px Georgia";
  ctx.fillText(w.title, 72, bottom - 74, 695);
  ctx.drawImage(qr, 838, bottom - 190, 170, 170);
}
const png = (canvas) =>
  new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error())), "image/png"),
  );
function download(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
export async function openStudio(w, selection, url, price, popup) {
  popup(`<div class="socialStudio"><div class="label">Estudio de difusión</div>
 <canvas width="1080" aria-label="Vista previa"></canvas>
 <div class="row"><select aria-label="Formato de imagen"><option value="post">Cuadrado · 1080 × 1080</option><option value="story">Historia · 1080 × 1920</option><option value="poster">Afiche · 1080 × 1350</option><option value="facebook">Portada de Facebook</option><option value="quote">Tarjeta de cita</option><option value="model">Libro 3D</option><option value="desk">Libro en escritorio</option><option value="library">Libro en biblioteca</option></select>
 <select aria-label="Paleta"><option value="paper">Papel</option><option value="night">Noche</option></select></div>
 <label>Título o fragmento · hasta 180 caracteres<textarea rows="3" maxlength="180"></textarea></label>
 <small>Selecciona un fragmento al leer para traerlo aquí. El QR abre la obra.</small>
 <output>Preparando imagen…</output><div class="row"><button disabled class="btn">Descargar PNG</button><button disabled class="pill">Carrusel ZIP · 3 piezas</button><button disabled class="pill">Kit de prensa ZIP</button><button disabled class="pill">Biografía TXT</button></div></div>`);
  const root = document.querySelector(".socialStudio"),
    canvas = root.querySelector("canvas"),
    area = root.querySelector("textarea"),
    [format, theme] = root.querySelectorAll("select"),
    [save, zip, kit, bio] = root.querySelectorAll("button"),
    status = root.querySelector("output");
  area.value = selection ? "“" + selection.slice(0, 178) + "”" : w.title;
  const qr = await QRCode.toCanvas(url, { width: 340, margin: 4 });
  let img = new Image();
  img.crossOrigin = "anonymous";
  img.src = w.cover;
  try {
    await img.decode();
    status.textContent = "";
  } catch {
    img = null;
    status.textContent =
      "Portada no disponible. Se usará el diseño tipográfico.";
  }
  const render = (target = canvas, index = 0) =>
    draw(
      target,
      w,
      img,
      qr,
      price,
      area.value.trim(),
      format.value,
      theme.value,
      index,
    );
  bindUIEvent(root, "input", () => render());
  render();
  save.disabled = zip.disabled = kit.disabled = bio.disabled = false;
  bindUIEvent(bio, "click", () =>
    download(
      new Blob(
        [
          w.author.name +
            "\n\n" +
            w.author.bio +
            "\n" +
            (w.author.website || ""),
        ],
        { type: "text/plain;charset=utf-8" },
      ),
      "biografia.txt",
    ),
  );
  bindUIEvent(kit, "click", async () => {
    kit.disabled = true;
    status.textContent = "Preparando material de prensa…";
    try {
      const files = await pressPack(w, img, qr, price, url, theme.value, png);
      download(
        new Blob([zipSync(files, { level: 0 })], { type: "application/zip" }),
        "prensa-" + w.id + ".zip",
      );
      status.textContent = img ? "Kit preparado." : "Kit sin portada externa.";
    } catch {
      status.textContent = "No se pudo exportar el kit.";
    } finally {
      kit.disabled = false;
    }
  });

  bindUIEvent(save, "click", async () => {
    try {
      download(await png(canvas), w.id + "-" + format.value + ".png");
    } catch {
      status.textContent = "No se pudo exportar la imagen.";
    }
  });
  bindUIEvent(zip, "click", async () => {
    zip.disabled = true;
    try {
      const files = {};
      const shots = [1, 2, 3].map((i) => {
        const c = document.createElement("canvas");
        c.width = 1080;
        render(c, i);
        return c;
      });
      for (const [i, c] of shots.entries())
        files["0" + (i + 1) + ".png"] = new Uint8Array(
          await (await png(c)).arrayBuffer(),
        );
      download(
        new Blob([zipSync(files, { level: 0 })], { type: "application/zip" }),
        w.id + ".zip",
      );
    } catch {
      status.textContent = "No se pudo crear el carrusel.";
    } finally {
      zip.disabled = false;
    }
  });
}
