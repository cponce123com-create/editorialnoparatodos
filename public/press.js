const pressStages = {
  DRAFT: "Original",
  EVALUATION: "Evaluación",
  CHANGES: "Cambios del autor",
  COPY: "Corrección de estilo",
  DESIGN: "Diseño y maquetación",
  PROOF: "Prueba de autor",
  READY: "Lista para publicar",
  LIVE: "Publicada",
  WITHDRAWN: "Retirada",
  REJECTED: "No seleccionada",
};
const pressActions = {
  create: "Original recibido",
  save: "Guardar edición",
  submit: "Enviar a evaluación",
  approve: "Aprobar para corrección",
  changes: "Solicitar cambios",
  reject: "No seleccionar",
  layout: "Pasar a diseño",
  proof: "Enviar prueba al autor",
  copy: "Volver a corrección",
  accept: "Dar conformidad de autor",
  revise: "Pedir ajustes",
  publish: "Publicar libro",
  hide: "Retirar del catálogo",
  republish: "Volver a publicar",
  note: "Añadir nota",
  assign: "Asignar equipo",
};
const crafts = {
  AUTHOR: "Escritor",
  EDITOR: "Editor",
  COPY: "Corrector",
  DESIGN: "Diseñador",
};
const callKinds = {
  MANUSCRIPT: "Manuscritos",
  CONTEST: "Concurso",
  ANTHOLOGY: "Antología",
};
function options(dict, value) {
  return Object.entries(dict)
    .map(
      ([k, t]) =>
        `<option value="${esc(k)}" ${k === value ? "selected" : ""}>${esc(t)}</option>`,
    )
    .join("");
}
function pressField(key, label, v = "", max = 120, required = true) {
  const attrs = `name="${key}" maxlength="${max}" ${required ? "required" : ""}`;
  return `<label>${label}${max > 180 ? `<textarea ${attrs} rows="${max > 5000 ? 14 : 3}">${esc(v)}</textarea>` : `<input ${attrs} value="${esc(v)}">`}</label>`;
}
function bookText(value = "") {
  return `<label>Desde Escribiendo · EPUB, Word o TXT<input type="file" accept=".epub,.docx,.txt" data-change-action="a6b40ab398829"></label><small>El EPUB conserva títulos y orden de capítulos. Solo se extrae texto. Máximo 5 MB y 80 000 caracteres.</small><div class="importReview" aria-live="polite"></div>${pressField("manuscript", "Original privado · inicia cada capítulo con ## y un espacio", value, 80000)}`;
}
function pressImport(el) {
  const file = el.files[0],
    f = el.form;
  if (!file) return;
  el.value = "";
  const review = el.closest("label").nextElementSibling.nextElementSibling;
  review.replaceChildren();
  const ticket = Symbol();
  el.importTicket = ticket;
  attempt(async () => {
    if (file.size > 5000000) throw Error("El archivo supera 5 MB.");
    const area = f.elements.manuscript,
      prior = area.value;
    if (!/\.(docx|txt|epub)$/i.test(file.name))
      throw Error("Selecciona EPUB, DOCX o TXT.");
    const book = /\.epub$/i.test(file.name)
      ? await (
          await import("/import.mjs")
        ).epub(new Uint8Array(await file.arrayBuffer()), true)
      : null;
    const text = book
      ? book.chapters.join("\n\n")
      : /\.docx$/i.test(file.name)
        ? (
            await (
              await import("/vendor/word.mjs")
            ).extractRawText({ arrayBuffer: await file.arrayBuffer() })
          ).value
        : await file.text();
    if (!text.trim() || text.length > 80000 || area.value !== prior)
      throw Error("Revisa el archivo y el límite de 80 000 caracteres.");
    if (el.importTicket !== ticket || !el.isConnected) return;
    if (book) {
      review.innerHTML =
        '<strong></strong><p></p><details><summary>Revisar capítulos</summary><ol></ol></details><button type="button" class="pill">Usar este manuscrito</button>';
      review.querySelector("strong").textContent = [book.title, book.author]
        .filter(Boolean)
        .join(" · ");
      review.querySelector("p").textContent =
        book.chapters.length +
        " capítulos · " +
        text.length +
        " caracteres. Revisa los créditos antes de guardar.";
      for (const part of book.chapters) {
        const li = document.createElement("li");
        li.textContent = part.split("\n")[0].slice(3);
        review.querySelector("ol").append(li);
      }
      bindUIEvent(review.querySelector("button"), "click", () => {
        if (area.value !== prior)
          return alert("El texto cambió. Selecciona el archivo de nuevo.");
        if (prior && !confirm("¿Reemplazar el texto del formulario?")) return;
        const title = f.elements.namedItem("title");
        if (title && !title.value && book.title.length <= title.maxLength)
          title.value = book.title;
        area.value = text;
        area.dispatchEvent(new Event("input", { bubbles: true }));
        review.textContent =
          "Texto incorporado. Revisa el original antes de guardarlo.";
      });
      return;
    }
    if (!prior || confirm("¿Reemplazar el texto del formulario?")) {
      area.value = text;
      area.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
}
function pressForm(kind, content, btn, id = "", rev = "") {
  return `<form class="pressForm" data-press="${kind}" data-id="${id}" data-rev="${rev}">${content}<button class="btn">${btn}</button><output></output></form>`;
}
function newEdition(id) {
  const w = panelData?.works.find((w) => w.id === id);
  popup(
    `<h2>Nuevo original</h2><p>El texto se guarda en la mesa privada. Si vas a venderlo, configura el precio antes de enviarlo a evaluación.</p>` +
      pressForm(
        "new",
        pressField("title", "Título", w?.title) +
          pressField("genre", "Género", w?.genre) +
          pressField("summary", "Sinopsis", w?.summary, 1500) +
          bookText(w?.cents ? "" : w?.content),
        "Crear expediente",
      ),
  );
}
function staffPanel() {
  return `<details class="workbox"><summary>Equipo editorial</summary><p>Los escritores conservan su panel. Una especialidad permite asignarles proyectos concretos.</p>${panelData.writers.map((x) => pressForm("craft", `<strong>${esc(x.name)}</strong><select name="craft" aria-label="Especialidad">${options(crafts, x.craft)}</select>`, "Actualizar", x.id)).join("") || "Crea primero una cuenta de escritor."}</details>`;
}
async function pressPage(id) {
  const { list, collections } = await api("editions");
  const root = user.role === "SUPERADMIN";
  const nav = `<div class="row between"><a href="#${user.role === "READER" ? "biblioteca" : "panel"}">← Mi cuenta</a><a class="pill" href="/convocatorias">Convocatorias ↗</a></div>`;
  if (!id)
    return (
      nav +
      `<div class="pressHero"><div class="label">No Para Todos · Producción</div><h1>Mesa editorial</h1><p>Del primer manuscrito a la edición digital.</p>${user.role !== "READER" ? '<button class="btn" data-action="a9f4c0392695a">+ Nuevo original</button>' : ""}</div>
 <div class="row between"><h2>Expedientes · ${list.length}</h2><select aria-label="Filtrar por etapa" data-change-action="a5545e0538d49"><option value="">Todas las etapas</option>${options(pressStages)}</select></div>
 ${list.map((e) => `<a class="pressRow" data-stage="${e.stage}" href="#mesa/${e.workId}"><img loading="lazy" src="/api/edition-file/${e.workId}/cover?v=${e.revision}" alt="${esc("Portada de " + e.work.title)}"><div><small>${esc(e.authorName)} · ${localDate(e.updated)}</small><h3>${esc(e.work.title)}</h3></div><span class="pill">${pressStages[e.stage]} →</span></a>`).join("") || "<p>Los originales y las asignaciones aparecerán aquí.</p>"}`
    );
  const e = await api("editions/" + id),
    w = e.work,
    path = "/api/edition-file/" + e.workId + "/";
  const actions = Object.keys(pressActions).filter((k) =>
    e.actions.includes(k),
  );
  const btn = (action) =>
    `<button class="${action === actions[0] ? "btn" : "pill"}" value="${action}">${pressActions[action]}</button>`;
  const download = (format, label, extension) =>
    `<a class="pill" href="${path + format}" download="${id}-${format}.${extension}">${label} ↓</a>`;
  const fields =
    (e.edit
      ? pressField("title", "Título", w.title) +
        pressField("genre", "Género", w.genre) +
        pressField("summary", "Sinopsis", w.summary, 1500) +
        pressField("authorName", "Firma pública", e.authorName) +
        pressField("biography", "Biografía", e.biography, 1500, false) +
        pressField("rights", "Derechos y licencia", e.rights, 1000, false) +
        `<label>Precio en soles · 0 publica el texto íntegro gratis<input type="number" name="price" min="0" max="10000" step=".01" value="${w.cents / 100}" required></label>`
      : "") +
    (e.edit
      ? pressField(
          "excerpt",
          "Muestra personalizada · opcional, hasta el 22 % del texto y 4 500 caracteres. En blanco se genera automáticamente.",
          e.excerpt,
          4500,
          false,
        )
      : "") +
    (e.copy || e.edit
      ? bookText(e.manuscript) +
        pressField("dedication", "Dedicatoria", e.dedication, 800, false)
      : "") +
    (e.design || e.edit || e.copy
      ? pressField(
          "credits",
          "Créditos de edición, imágenes y diseño",
          e.credits,
          1000,
          false,
        )
      : "") +
    (e.design || e.edit
      ? `<fieldset><legend>Colección</legend><div class="collectionGrid">${collections.map((c) => `<label style="background:${c.bg};color:${c.ink}"><input type="radio" name="collection" value="${c.id}" ${e.collection === c.id ? "checked" : ""}>${esc(c.label)}</label>`).join("")}</div></fieldset><label>Ilustración de portada · JPG, PNG o WebP de hasta 5 MB<input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label>${e.hasArt ? '<label><input type="checkbox" name="removeArt"> Volver al motivo de la colección</label>' : ""}`
      : "");
  const assignments = root
    ? pressForm(
        "assign",
        Object.entries({
          editorId: "EDITOR",
          copyId: "COPY",
          designId: "DESIGN",
        })
          .map(
            ([k, role]) =>
              `<label>${crafts[role]}<select name="${k}"><option value="">Dirección editorial</option>${options(Object.fromEntries(e.team.filter((t) => t.craft === role).map((t) => [t.id, t.name])), e[k])}</select></label>`,
          )
          .join(""),
        "Asignar equipo",
        id,
        e.revision,
      )
    : "";
  const trail = e.history
    .slice()
    .reverse()
    .map(
      (x) =>
        `<div class="item"><strong>${esc(pressActions[x.action])}</strong> · ${esc(x.name)}<br><small>${localDate(x.time)}</small><p>${esc(x.note)}</p></div>`,
    )
    .join("");
  return `<a href="#mesa">← Mesa editorial</a><div class="pressTitle"><div class="label">${pressStages[e.stage]} · Versión ${e.revision}</div><h1>${esc(w.title)}</h1><p>${esc(e.authorName)} · ${money(w)} · ${esc(w.genre)}</p></div>
 <section class="proofGrid"><div><div class="jackets">${["cover", "back"].map((k) => `<a href="${path + k}" target="_blank" rel="noopener"><img alt="${k === "cover" ? "Portada" : "Contraportada"}" src="${path + k}?v=${e.revision}"></a>`).join("")}</div>
 <h3>Pruebas y archivos</h3><p>Las descargas reflejan la última versión guardada.</p>
 <div class="row"><a class="btn" href="${path}pdf?inline=1" target="_blank" rel="noopener">Ver prueba PDF ↗</a>${download("pdf", "PDF", "pdf")}${download("epub", "EPUB", "epub")}${download("cover", "Portada", "jpg")}${download("back", "Contraportada", "jpg")}${download("sample", "Muestra", "pdf")}${download("qr", "Código QR", "png")}${download("sheet", "Ficha comercial", "pdf")}</div>
 <details class="workbox"><summary>Leer original privado</summary><div class="manuscript">${esc(e.manuscript)}</div></details>
 <details class="workbox"><summary>${w.cents ? "Muestra que verá el público" : "Muestra promocional · obra gratuita"}</summary><div class="manuscript">${esc(e.publicSample)}</div></details>
 ${
   e.earlier.length
     ? `<details class="workbox"><summary>Originales anteriores · últimas cinco versiones</summary>${e.earlier
         .slice()
         .reverse()
         .map(
           (x) =>
             `<details><summary>Versión ${x.revision}</summary><div class="manuscript">${esc(x.manuscript)}</div>${e.edit || e.copy ? '<button type="button" data-action="a5ee3729a9365">Recuperar texto en el formulario</button>' : ""}</details>`,
         )
         .join("")}</details>`
     : ""
 }
 ${fields ? '<details class="workbox" open><summary>Editar esta versión</summary>' + pressForm("save", fields, "Guardar edición", id, e.revision) + "</details>" : ""}</div>
 <aside><section class="pressDecision"><div class="label">Siguiente paso</div><h2>${pressStages[e.stage]}</h2>
 ${e.stage === "LIVE" ? `<a class="pill" href="/obra/${id}">Ver publicación ↗</a>` : ""}
 ${!actions.length && e.stage !== "LIVE" ? "<p>Esperando la intervención de la persona responsable.</p>" : ""}
 <form data-press="decide" class="pressForm" data-id="${id}" data-rev="${e.revision}">${pressField("note", "Comentario para el equipo", "", 1500, false)}${actions.map(btn).join("")}${btn("note")}<output></output></form></section>
 ${assignments ? '<details class="workbox"><summary>Asignar responsables</summary>' + assignments + "</details>" : ""}<h3>Bitácora del equipo</h3>${trail}</aside></section>`;
}
function recoverText(btn) {
  const area = document.querySelector(
    ".pressForm[data-press=save] textarea[name=manuscript]",
  );
  if (
    confirm(
      "¿Copiar esta versión al formulario? Revisa el texto antes de guardarlo.",
    )
  ) {
    area.value = btn.previousElementSibling.textContent;
    area.dispatchEvent(new Event("input", { bubbles: true }));
    area.closest("details").open = true;
    area.focus();
  }
}
function createCall() {
  popup(
    "<h2>Abrir convocatoria</h2>" +
      pressForm(
        "call",
        pressField("title", "Título") +
          `<label>Modalidad<select name="kind">${options(callKinds)}</select></label><label>Cierre en tu hora local<input type="datetime-local" name="deadline" required></label>` +
          pressField(
            "rules",
            "Bases, criterios, derechos y condiciones de publicación",
            "",
            4000,
          ),
        "Abrir convocatoria",
      ),
  );
}
function enterCall(id) {
  if (!user) return access();
  popup(
    "<h2>Enviar propuesta</h2>" +
      pressForm(
        "enter",
        pressField("title", "Título") +
          pressField("byline", "Firma pública", user.name) +
          bookText() +
          '<label><input type="checkbox" name="consent" required> Tengo los derechos, acepto las bases y autorizo el uso indicado y la difusión del título y firma si se selecciona mi obra.</label>',
        "Enviar propuesta",
        id,
      ),
  );
}
async function callsPage() {
  const rows = await api("calls"),
    root = user?.role === "SUPERADMIN";
  return `<div class="pressHero"><div class="label">Participa · No Para Todos</div><h1>Convocatorias</h1><p>Manuscritos, concursos literarios y antologías colectivas.</p>${root ? '<button class="btn" data-action="ac9642287c0ff">Abrir convocatoria</button>' : ""}</div>${
    rows
      .map((c) => {
        const open = !c.closed && new Date(c.deadline) > new Date();
        return `<section class="callPaper"><div class="label">${callKinds[c.kind]} · ${open ? "Cierra" : "Cerrada"} · ${localDate(c.deadline)}</div><h2>${esc(c.title)}</h2><p>${esc(c.rules)}</p>
 ${c.result ? "<strong>Resultado · " + esc(c.result) + "</strong>" : ""}
 ${!root && c.entries.length ? "<p>Propuesta recibida ✓</p>" : open && !root ? `<button class="btn" data-action="ad153188f2b5e" data-click-args="${esc(JSON.stringify([c.id]))}">Participar</button>` : ""}
 ${root && !c.closed ? pressForm("decision", "<h3>Propuestas privadas · " + c.entries.length + "</h3>" + c.entries.map((x) => `<div class="row"><label><input type="checkbox" name="ids" value="${x.id}">${esc(x.title)} · ${esc(x.byline)}</label><button type="button" data-action="a3bd886172f90" data-click-args="${esc(JSON.stringify([x.id]))}">Leer ↗</button></div>`).join("") + "<small>Selecciona una obra o varias para una antología. Si no marcas ninguna, se cerrará sin selección.</small>", "Cerrar y anunciar resultado", c.id) : ""}</section>`;
      })
      .join("") || "<p>Aún no hay convocatorias. Vuelve pronto.</p>"
  }`;
}
function viewEntry(id) {
  attempt(async () => {
    const x = await api("submissions/" + id);
    popup(
      "<h2>" +
        esc(x.title) +
        '</h2><div class="manuscript">' +
        esc(x.manuscript) +
        "</div>",
    );
  });
}
document.addEventListener("input", (ev) => {
  const f = ev.target.closest("form[data-press=save]");
  if (f) f.dataset.dirty = "1";
});
window.addEventListener(
  "hashchange",
  (ev) => {
    if (!document.querySelector(".pressForm[data-dirty]")) return;
    if (
      !confirm("Hay cambios de edición sin guardar. ¿Salir y descartarlos?")
    ) {
      ev.stopImmediatePropagation();
      history.replaceState(null, "", ev.oldURL);
    }
  },
  true,
);
window.addEventListener("beforeunload", (e) => {
  if (document.querySelector(".pressForm[data-dirty]")) {
    e.preventDefault();
    e.returnValue = "";
  }
});
document.addEventListener(
  "submit",
  async (event) => {
    const f = event.target;
    if (!f.dataset.press) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const d = new FormData(f),
      b = Object.fromEntries(d),
      { press, id, rev } = f.dataset,
      action = event.submitter?.value;
    const out = f.querySelector("output");
    if (press !== "save" && document.querySelector(".pressForm[data-dirty]")) {
      out.textContent = "Guarda los cambios de edición antes de continuar.";
      return;
    }
    if (
      [
        "publish",
        "republish",
        "decision",
        "hide",
        "reject",
        "accept",
        "enter",
      ].includes(action || press) &&
      !confirm(
        press === "decision"
          ? "¿Cerrar la convocatoria y hacer público el resultado?"
          : press === "enter"
            ? "¿Enviar la propuesta definitiva?"
            : "¿Confirmas esta decisión sobre la versión guardada?",
      )
    )
      return;
    f.inert = true;
    out.textContent = "Guardando…";
    try {
      let result;
      switch (press) {
        case "craft":
          await api("team/" + id, b);
          break;
        case "call":
          await api("calls", {
            ...b,
            deadline: new Date(b.deadline).toISOString(),
          });
          break;
        case "enter":
          await api("calls/" + id + "/submit", { ...b, consent: !!b.consent });
          break;
        case "decision":
          result = await api("calls/" + id + "/decision", {
            ids: d.getAll("ids"),
          });
          break;
        case "new":
          result = await api("editions", b);
          break;
        default:
          d.set("revision", rev);
          d.set("action", action || press);
          await api("editions/" + id, d);
      }
      delete f.dataset.dirty;
      dlg.close();
      if (result?.id) {
        go("mesa/" + result.id);
        return;
      }
      if (["publish", "republish", "hide"].includes(action)) await load();
      await render();
    } catch (err) {
      out.textContent = err.message;
    } finally {
      f.inert = false;
    }
  },
  true,
);
