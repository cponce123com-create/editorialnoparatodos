import { importFile } from "./portability.js";
import { escapeText as esc, renderPost } from "./medium-parser.js";
const kinds = ["Opinión", "Panfleto", "Ensayo", "Relato", "Poema", "Capítulo"];
export function mountMedium(root, api) {
  const q = (s) => root.querySelector(s);
  root.innerHTML = `<div class="mediumIntro"><div class="label">Archivo de autor</div><h2>Trae tus historias</h2>
 <p>Elige tu archivo de Medium o Substack (ZIP), WordPress (XML o WXR), Word (DOCX) o Markdown (MD). Analizamos el contenido en tu dispositivo.</p>
 <label>Archivo de publicaciones<input type="file" accept=".zip,.docx,.md,.markdown,.xml,.wxr"></label>
 <small>Hasta 50 MB y 250 artículos. Para retomar una importación, elige el mismo archivo y vuelve a adjuntar las fotos manuales. Las fotos que subas a Cloudinary tendrán URL pública aunque el borrador sea privado.</small></div>
 <p role="status"></p><div class="mediumResults"></div><div class="mediumHistory"></div>`;
  const file = q("input"),
    status = q('[role="status"]'),
    results = q(".mediumResults");
  const history = q(".mediumHistory");
  async function refresh() {
    try {
      const rows = await api("medium/recent");
      history.innerHTML = rows.length
        ? `<h2>Últimas importaciones</h2><ul>${rows
            .map(
              ({
                work,
                originalUrl,
                originalDate,
                importedAt,
                warnings,
              }) => `<li><b>${esc(work.title)}</b> · Importado el ${esc(importedAt.slice(0, 10))}
      ${work.state === "DRAFT" ? '<a href="#editar/' + encodeURIComponent(work.id) + '">Editar borrador</a>' : ""}
      ${originalUrl ? '<a href="' + esc(originalUrl) + '" target="_blank" rel="noopener noreferrer">Original ↗</a>' : ""}
      ${esc(originalDate?.slice(0, 10))} ${warnings.map(esc).join(" · ")}</li>`,
            )
            .join("")}</ul>`
        : "";
    } catch {
      history.textContent = "No se pudo consultar el historial.";
    }
  }
  refresh();
  file.addEventListener("change", async () => {
    const zip = file.files[0];
    if (!zip) return;
    file.disabled = true;
    results.replaceChildren();
    status.textContent = "Analizando el archivo…";
    try {
      if (zip.size > 50000000) throw Error("El archivo supera 50 MB.");
      const { posts, archive, errors, platform } = await importFile(
        new Uint8Array(await zip.arrayBuffer()),
        zip.name,
        document,
        async (data) => {
          const path = "/vendor/word.mjs";
          return (await import(path)).wordArticle(data);
        },
      );
      const { items, selection } = await api("medium/inspect", {
        archive,
        sources: posts.map((p) => p.source),
      });
      const done = new Map(items.map((i) => [i.source, i]));
      const saved = new Map(selection?.map((i) => [i.source, i]));
      const cache = new Map();
      results.innerHTML = `<div class="row between"><h2>${esc(platform)} · Elige tus artículos</h2><button class="pill" type="button">Seleccionar todos</button></div>
 ${errors.length ? `<details><summary>Archivos omitidos · ${errors.length}</summary><p>${errors.map(esc).join("<br>")}</p></details>` : ""}
 <div class="row batchTopic"><label>Tema común<input maxlength="120" placeholder="Ej. Cultura"></label><button type="button" class="pill">Aplicar a la selección</button><output></output></div>
 <div class="mediumList"></div><div class="mediumRun"><p class="estimate"></p><progress aria-label="Artículos guardados" value="0" max="${posts.length}"></progress>
 <div class="row"><button class="btn run">Importar como borradores</button><button class="pill pause" hidden>Pausar</button></div><small>Solo se guardan borradores privados. Mantén la pestaña abierta. Si falta una foto, puedes reintentar o aceptar marcadores en su lugar.</small></div>`;
      const run = q(".run"),
        pause = q(".pause"),
        all = q(".between button"),
        progress = q("progress");
      let paused = false;
      const rows = posts.map((p) => {
        const opt = saved.get(p.source),
          previous = done.get(p.source);
        const row = document.createElement("section");
        row.className = "mediumRow";
        row.innerHTML = `<label class="mediumPick"><input type="checkbox" ${!previous && (!selection || opt) ? "checked" : ""}><b>${esc(p.title)}</b></label>
 <small>${p.draft ? "Borrador de origen" : "Publicado"} · ${p.originalDate?.slice(0, 10) || "Sin fecha"} · ${p.images.length} imágenes</small>
 <div class="outcome"></div>
 <details><summary>Vista previa y opciones</summary>
 <fieldset><legend>Ficha editorial</legend><div class="mediumFields">
 <label>Formato<select name="kind">${kinds.map((k) => `<option ${opt?.kind === k ? "selected" : ""}>${k}</option>`).join("")}</select></label>
 <label>Tema<input name="genre" maxlength="120" required value="${esc(opt?.genre || p.labels[0]?.slice(0, 120) || "General")}"></label>
 <label>Seudónimo opcional<input name="penName" maxlength="60" value="${esc(opt?.penName)}"></label>
 <label>Etiquetas separadas por comas<input name="tags" maxlength="300" value="${esc(opt?.tags ?? p.labels.join(", ").slice(0, 300))}"></label></div>
 <label><input type="checkbox" name="date" ${p.originalDate && (opt?.date ?? true) ? "checked" : ""} ${!p.originalDate ? "disabled" : ""}> Conservar fecha original</label>
 ${
   p.images.length
     ? `<label><input type="checkbox" name="cover" ${(opt?.cover ?? true) ? "checked" : ""}> Usar ${p.coverIndex !== undefined ? "la imagen destacada" : "la primera imagen"} como portada</label>
 <label><input type="checkbox" name="skip" ${opt?.skip ? "checked" : ""}> Guardar con marcadores si faltan imágenes</label>`
     : ""
 }${p.images.length ? `<details><summary>Adjuntar o reemplazar imágenes · ${p.images.length}</summary><p>Para imágenes de servidores externos, adjunta una copia local de hasta 5 MB.</p>${p.images.map((img, i) => `<label>Imagen ${i + 1} · ${esc(img.alt || img.caption || img.src.split("/").pop().slice(0, 80))}<input type="file" data-photo="${i}" accept="image/jpeg,image/png,image/webp"></label>`).join("")}</details>` : ""}</fieldset>
 ${p.originalUrl ? `<a href="${esc(p.originalUrl)}" target="_blank" rel="noopener noreferrer">Ver original ↗</a>` : ""}
 <p>${esc(p.summary)}</p><div class="articleBody"></div></details>`;
        const find = (s) => row.querySelector(s),
          pick = find("input"),
          fields = find("fieldset"),
          out = find(".outcome"),
          details = find("details");
        const input = (n) => find('[name="' + n + '"]');
        const signature = () =>
          (input("penName").parentElement.hidden =
            input("kind").value !== "Panfleto");
        for (const picker of fields.querySelectorAll("[data-photo]")) {
          const img = p.images[Number(picker.dataset.photo)],
            initial = img.file;
          picker.addEventListener("change", () => {
            const f = picker.files[0];
            if (f?.size > 5000000) {
              picker.value = "";
              img.file = initial;
              out.textContent = "La foto supera 5 MB.";
            } else {
              img.file = f || initial;
              out.textContent = f ? "Imagen local seleccionada." : "";
            }
            update();
          });
        }
        signature();
        input("kind").addEventListener("change", signature);
        details.addEventListener("toggle", () => {
          if (details.open && !find(".articleBody").childNodes.length) {
            const urls = p.images.map((img) =>
              img.file ? URL.createObjectURL(new Blob([img.file])) : null,
            );
            find(".articleBody").innerHTML = renderPost(p, urls);
            for (const img of find(".articleBody").querySelectorAll("img")) {
              const release = () => URL.revokeObjectURL(img.src);
              img.addEventListener("load", release, { once: true });
              img.addEventListener("error", release, { once: true });
            }
          }
        });
        function finish(item) {
          pick.checked = false;
          pick.disabled = true;
          fields.disabled = true;
          out.innerHTML =
            (item.duplicate ? "Ya importado" : "Guardado") +
            (item.work?.state && item.work.state !== "DRAFT"
              ? ""
              : ' · <a href="#editar/' +
                encodeURIComponent(item.workId) +
                '">Editar borrador →</a>') +
            " " +
            item.warnings.map(esc).join(" · ");
        }
        if (previous) finish({ ...previous, duplicate: true });
        else out.textContent = p.warnings.join(" · ");
        q(".mediumList").append(row);
        return {
          p,
          pick,
          fields,
          out,
          finish,
          choice: () => ({
            source: p.source,
            kind: input("kind").value,
            genre: input("genre").value.trim(),
            tags: input("tags").value,
            penName: input("penName").value.trim(),
            date: input("date").checked,
            cover: input("cover")?.checked,
            skip: input("skip")?.checked,
          }),
        };
      });
      const selected = () => rows.filter((x) => x.pick.checked);
      const apply = q(".batchTopic button");
      apply.addEventListener("click", () => {
        const genre = q(".batchTopic input").value.trim();
        const output = q(".batchTopic output");
        if (!genre) {
          output.textContent = "Escribe un tema.";
          return;
        }
        const list = selected().filter((x) => !x.pick.disabled);
        for (const x of list)
          x.fields.querySelector('[name="genre"]').value = genre;
        output.textContent = "Artículos actualizados · " + list.length;
      });
      function update() {
        const list = selected(),
          photos = list.flatMap((x) => x.p.images);
        const distinct = new Set(photos.map((x) => x.file || x.src));
        q(".estimate").textContent =
          list.length +
          " seleccionados · " +
          distinct.size +
          " imágenes distintas · " +
          (distinct.size * 0.25).toFixed(2) +
          " MB estimados a 250 KB por imagen. El tamaño real varía.";
        apply.disabled = run.disabled = !list.length;
        all.disabled = rows.every((x) => x.pick.disabled);
        all.textContent =
          list.length &&
          list.length === rows.filter((x) => !x.pick.disabled).length
            ? "Deseleccionar todos"
            : "Seleccionar todos";
      }
      all.addEventListener("click", () => {
        const value = all.textContent === "Seleccionar todos";
        for (const x of rows) if (!x.pick.disabled) x.pick.checked = value;
        update();
      });
      rows.forEach((x) => x.pick.addEventListener("change", update));
      progress.value = items.length;
      status.textContent =
        posts.length +
        " artículos · " +
        items.length +
        " ya importados" +
        (selection ? " · Selección recuperada" : "");
      update();
      pause.addEventListener("click", () => {
        paused = true;
        pause.disabled = true;
        status.textContent = "Pausando tras la operación en curso…";
      });
      run.addEventListener("click", async () => {
        const batch = selected(),
          choices = batch.map((x) => x.choice());
        if (choices.some((x) => !x.genre)) {
          status.textContent = "Escribe un tema para cada artículo.";
          return;
        }
        paused = false;
        pause.hidden = false;
        pause.disabled = false;
        apply.disabled = all.disabled = run.disabled = file.disabled = true;
        const editable = rows.filter((x) => !x.pick.disabled);
        editable.forEach((x) => (x.fields.disabled = x.pick.disabled = true));
        let savedCount = 0,
          failures = 0;
        progress.max = batch.length;
        progress.value = 0;
        try {
          const { revision } = await api("medium/start", {
            archive,
            selection: choices,
          });
          for (const [index, x] of batch.entries()) {
            if (paused || !root.isConnected) break;
            const { p, out } = x,
              choice = choices[index],
              warnings = [...p.warnings],
              urls = [];
            status.textContent =
              "Artículo " +
              (index + 1) +
              " de " +
              batch.length +
              " · " +
              p.title;
            try {
              for (const [i, img] of p.images.entries()) {
                if (paused || !root.isConnected) break;
                if (img.onlyCover && !choice.cover) continue;
                out.textContent =
                  "Procesando imagen " + (i + 1) + " de " + p.images.length;
                const key = img.file || img.src;
                try {
                  if (!cache.has(key)) {
                    let data = { archive, url: img.src };
                    if (img.file) {
                      data = new FormData();
                      data.append("archive", archive);
                      data.append("image", new Blob([img.file]), "foto");
                    }
                    const result = await api("medium/asset", data);
                    cache.set(key, result.url);
                  }
                  urls[i] = cache.get(key);
                } catch (e) {
                  if (!choice.skip || [401, 403, 409, 429].includes(e.status))
                    throw e;
                  warnings.push("Imagen " + (i + 1) + " pendiente");
                }
              }
              if (paused || !root.isConnected) {
                out.textContent = "En pausa";
                break;
              }
              const coverIndex = p.coverIndex ?? 0;
              const { alt, credit, caption } = p.images[coverIndex] || {};
              const result = await api("medium/draft", {
                archive,
                revision,
                source: p.source,
                title: p.title,
                summary: p.summary,
                html: renderPost(p, urls),
                originalUrl: p.originalUrl,
                originalDate: p.originalDate,
                warnings,
                cover: urls[coverIndex],
                alt,
                credit,
                caption,
              });
              done.set(p.source, result);
              x.finish({
                workId: result.id,
                duplicate: result.duplicate,
                warnings,
              });
              progress.value = ++savedCount;
            } catch (e) {
              failures++;
              out.textContent = "Pendiente · " + e.message;
              if (
                [401, 403, 409, 429].includes(e.status) ||
                !navigator.onLine
              ) {
                paused = true;
                break;
              }
            }
          }
          status.textContent =
            (paused ? "En pausa" : "Proceso terminado") +
            " · " +
            savedCount +
            " de " +
            batch.length +
            " guardados · " +
            failures +
            " con errores.";
        } catch (e) {
          status.textContent = e.message;
        } finally {
          for (const x of editable)
            if (!done.has(x.p.source))
              x.fields.disabled = x.pick.disabled = false;
          pause.hidden = true;
          file.disabled = false;
          refresh();
          run.textContent = "Continuar importación";
          update();
        }
      });
    } catch (e) {
      status.textContent = "No se pudo analizar el archivo. " + e.message;
    } finally {
      file.disabled = false;
      file.value = "";
    }
  });
}
