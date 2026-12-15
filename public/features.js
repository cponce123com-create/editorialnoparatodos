const statuses = [
  "Quiero leer",
  "Leyendo",
  "Terminado",
  "En pausa",
  "Abandonado",
];
const yearPE = () => String(new Date(Date.now() - 18000000).getUTCFullYear());
const localDate = (x) =>
  new Date(x).toLocaleString("es-PE", {
    dateStyle: "medium",
    timeStyle: "short",
  });
async function attempt(fn) {
  try {
    return await fn();
  } catch (err) {
    popup(esc(err.message));
  }
}
function drafts(w) {
  return `<details class="workbox"><summary>Edición, historial y publicación por entregas</summary>
 <div class="row"><button type="button" data-action="ab0c6370787fe">Historial</button>
 <button type="button" data-action="af0bdf0639d2b">Compartir borrador</button>
 <button type="button" data-action="ae0efa64fb5a4">Notas editoriales</button></div>
 <label>Serie o saga<select name="seriesId"><option value="">Obra independiente</option>${(panelData.series || []).map((x) => `<option value="${x.id}" ${w.seriesId === x.id ? "selected" : ""}>${esc(x.title)}</option>`).join("")}</select></label>
 <button type="button" data-action="a7380d8063b1c">+ Crear serie</button>
 <div class="row"><label>Temporada<input type="number" name="season" min="1" max="9999" value="${w.season || 1}"></label><label>Entrega<input type="number" name="episode" min="1" max="9999" value="${w.episode || 1}"></label></div><small>Las entregas son gratuitas. Cada número se usa una vez por temporada.</small></details>`;
}
async function newSeries(f) {
  const title = prompt("Nombre de la serie o saga");
  if (title)
    await attempt(async () => {
      const series = await api("series", { title });
      f.elements.seriesId.add(new Option(series.title, series.id, true, true));
      f.elements.seriesId.dispatchEvent(new Event("input", { bubbles: true }));
    });
}
async function draftAction(action) {
  const f = $("form[data-path=works]");
  await f.flush();
  await f.flush();
  const id = f.elements.id.value;
  if (!id || !f.synced())
    return popup("Guarda primero los cambios del borrador.");
  await attempt(async () => {
    if (action === "notes") return editorialNotes(id);
    if (action === "preview") {
      popup(
        '<h2>Revisión privada</h2><p>Cualquier persona con el enlace podrá leer esta versión durante siete días. Generar otro enlace anula el anterior.</p><button class="btn" id="issue">Crear enlace</button><button id="revoke">Revocar enlace</button>',
      );
      bindUIEvent($("#issue"), "click", () =>
        attempt(async () => {
          const { key } = await api("preview/" + id, {});
          popup(
            `<label>Enlace de lectura<input readonly data-action="aabdb74506dc1" value="${location.origin}/#privado/${key}"></label><button data-action="a56f094d996dd">Copiar</button>`,
          );
        }),
      );
      bindUIEvent($("#revoke"), "click", () =>
        attempt(async () => {
          await api("preview/" + id, { revoke: true });
          popup("Enlace revocado.");
        }),
      );
      return;
    }
    const { versions } = await api("history/" + id);
    if (!versions.length)
      return popup("El historial aparecerá cuando guardes una nueva versión.");
    popup(
      `<h2>Historial</h2><label>Comparar con el borrador actual<select id="versions">${versions.map((v, i) => `<option value="${v.id}">Versión ${versions.length - i} · archivada el ${localDate(v.created)}</option>`).join("")}</select></label><small>Texto anterior tachado y texto actual resaltado</small><div class="changes"></div><button id="restore" class="btn">Restaurar esta versión</button>`,
    );
    const picker = $("#versions"),
      btn = $("#restore"),
      out = $(".changes");
    bindUIEvent(picker, "change", () =>
      attempt(async () => {
        btn.disabled = true;
        const v = picker.value;
        const [old, { compare }] = await Promise.all([
          api("history/" + id + "/" + v),
          import("/studio.js"),
        ]);
        if (picker.value !== v) return;
        const parts = [
          ["title", "Título"],
          ["summary", "Resumen"],
          ["genre", "Tema"],
          ["content", "Texto"],
        ];
        const previousWords = (old.content || "").match(/\S+/g)?.length || 0;
        const currentWords =
          f.elements.content.value.match(/\S+/g)?.length || 0;
        const metadata = [
          ["kind", "Formato"],
          ["penName", "Seudónimo"],
          ["coverCaption", "Pie de portada"],
          ["coverCredit", "Crédito de portada"],
          ["coverAlt", "Descripción accesible"],
        ].filter(
          ([key]) =>
            f.elements[key] && (old[key] || "") !== f.elements[key].value,
        );
        const coverChanged =
          f.elements.image?.files?.length ||
          old.cover !== f.querySelector(".coverPreview")?.dataset.original;
        const preview = f.classList.contains("columnStudio")
          ? '<div class="versionMeta">' +
            (coverChanged ? "<p>La portada cambió.</p>" : "") +
            metadata
              .map(
                ([key, label]) =>
                  "<p><b>" +
                  label +
                  "</b> " +
                  compare(old[key] || "", f.elements[key].value, esc) +
                  "</p>",
              )
              .join("") +
            (old.articleHtml !== f.elements.articleHtml.value &&
            old.content === f.elements.content.value
              ? "<p>Cambió el formato o el contenido multimedia.</p>"
              : "") +
            "</div>"
          : "";
        const changes = parts
          .filter(([key]) => (old[key] || "") !== f.elements[key].value)
          .map(
            ([key, label]) =>
              "<h3>" +
              label +
              "</h3>" +
              compare(old[key] || "", f.elements[key].value, esc),
          )
          .join("");
        out.innerHTML =
          `<p>Palabras · ${previousWords} antes, ${currentWords} ahora</p>` +
          preview +
          (changes ||
            "<p>El título, el resumen, el tema y el texto coinciden.</p>") +
          '<details><summary>Leer versión anterior completa</summary><div style="white-space:pre-wrap">' +
          esc(old.content || "") +
          "</div></details>";
        btn.disabled = false;
        bindUIEvent(btn, "click", () =>
          attempt(async () => {
            if (
              confirm(
                "¿Restaurar esta versión? La actual se conservará en el historial.",
              )
            ) {
              await api("restore/" + id, {
                version: v,
                updated: f.elements.updated.value,
              });
              location.reload();
            }
          }),
        );
      }),
    );
    picker.dispatchEvent(new Event("change"));
  });
}
async function editorialNotes(id, quote = "") {
  const notes = await api("notes/" + id);
  popup(`<h2>Notas privadas</h2><p>Solo el autor y la dirección editorial pueden leerlas.</p>
 <label>Fragmento exacto<textarea id="excerpt" maxlength="800">${esc(quote)}</textarea></label><label>Observación<textarea id="noteText" maxlength="1500"></textarea></label><button class="btn" id="annotate">Añadir observación</button>
 ${notes.map((n) => `<article class="annotation"><strong>${esc(n.name)}</strong><blockquote>${esc(n.quote)}</blockquote><p>${esc(n.body)}</p><button data-action="ab6936f37b774" data-click-args="${esc(JSON.stringify([id, n.id, !n.done]))}">${n.done ? "✓ Resuelta · Reabrir" : "Resolver"}</button></article>`).join("")}`);
  bindUIEvent($("#annotate"), "click", () =>
    saveAnnotation(id, {
      quote: $("#excerpt").value,
      body: $("#noteText").value,
    }),
  );
}
function saveAnnotation(id, data) {
  return attempt(async () => {
    await api("notes/" + id, data);
    await editorialNotes(id);
  });
}
async function privateView(key) {
  try {
    const w = await api("preview-open", { key });
    return `<article class="read articleBody"><div class="label">Prueba privada · No difundir</div><h1>${esc(w.title)}</h1><p>${esc(w.summary)}</p>${coverFigure(w)}${w.articleHtml || formatText(w.content)}</article>`;
  } catch {
    return "Enlace vencido o revocado.";
  }
}
function sagaPanel() {
  const series = panelData.series || [];
  if (!series.length) return "";
  return (
    "<h2>Mis series</h2>" +
    series
      .map(
        (x) =>
          `<div class="item row"><strong>${esc(x.title)}</strong>${works.some((w) => w.seriesId === x.id) ? `<a href="#serie/${x.id}">Ver entregas</a><button class="pill" data-action="a9f4fe12e9214" data-click-args="${esc(JSON.stringify([x.id]))}">Compilar libro</button>` : "Sin publicar"}</div>`,
      )
      .join("")
  );
}
function compileSeries(id) {
  if (
    confirm(
      "¿Crear un borrador de libro gratuito con el texto de las entregas publicadas?",
    )
  )
    attempt(async () => go("editar/" + (await api("compile/" + id, {})).id));
}
function ordered(id) {
  return works
    .filter((w) => w.seriesId === id)
    .sort((a, b) => a.season - b.season || a.episode - b.episode);
}
function episodeNav(w) {
  if (!w.seriesId) return "";
  const rows = ordered(w.seriesId),
    i = rows.indexOf(w);
  return `<div class="episodeNav row between">${i > 0 ? `<a href="${url(rows[i - 1])}">← Anterior</a>` : ""}<a href="#serie/${w.seriesId}">${esc(w.series.title)} · T${w.season} / ${w.episode}</a>${rows[i + 1] ? `<a href="${url(rows[i + 1])}">Siguiente →</a>` : ""}</div>`;
}
function seriesGrid() {
  const list = blogIndex?.series ?? [
    ...new Map(
      works.filter((w) => w.seriesId).map((w) => [w.seriesId, w]),
    ).values(),
  ];
  return list.length
    ? "<h2>Series y sagas</h2>" +
        list
          .map(
            (w) =>
              `<a class="item row" href="#serie/${w.seriesId}"><img loading="lazy" src="${esc(jacketSource(w.cover))}" alt="${esc(w.coverAlt || "Portada de " + w.title)}"><strong>${esc(w.seriesTitle ?? w.series.title)}</strong> · ${esc(w.authorName ?? w.author.name)} · ${w.episodes ?? ordered(w.seriesId).length} entregas →</a>`,
          )
          .join("")
    : "";
}
async function seriesPage(id) {
  const list = ordered(id);
  if (!list.length) return "Serie no disponible";
  const data = await api("series/" + id),
    following = item("series", id);
  const recent = shelf.items.find(
    (x) => x.kind === "progress" && list.some((w) => w.id === x.target),
  );
  return `<div class="label">Serie · ${esc(list[0].author.name)}</div><h1>${esc(data.title)}</h1>
 <div class="row"><button class="btn" data-action="a59afdd43709a" data-click-args="${esc(JSON.stringify([id, !following]))}">${following ? "Cancelar suscripción" : "Suscribirme a nuevas entregas"}</button>${recent ? `<a class="pill" href="/obra/${recent.target}#continuar">Continuar leyendo</a>` : ""}</div>
 ${list.map((w) => `<a class="item row" href="${url(w)}"><span class="label">Temporada ${w.season} · ${w.episode}</span><strong>${esc(w.title)}</strong> · ${w.minutes} min →</a>`).join("")}
 ${data.upcoming.length ? "<h2>Próximamente</h2>" + data.upcoming.map((w) => `<p>Temporada ${w.season} · Entrega ${w.episode} · ${localDate(w.scheduled)}</p>`).join("") : ""}`;
}
function shelving(w) {
  if (!user) return "";
  return `<div class="row organize"><select aria-label="Estado de lectura" data-change-action="a119e9188f382" data-change-args="${esc(JSON.stringify([w.id]))}"><option value="">Estado de lectura</option>${statuses.map((x) => `<option ${item("status", w.id) === x ? "selected" : ""}>${x}</option>`).join("")}</select><button class="pill" data-action="a6c95d8253a98" data-click-args="${esc(JSON.stringify([w.id]))}">${esc(item("collection", w.id) || "+ Colección")}</button></div>`;
}
function collectWork(id) {
  const name = prompt(
    "Nombre de la colección. Déjalo vacío para retirar la obra.",
    item("collection", id) || "",
  );
  if (name !== null)
    changeItem("collection", id, !!name.trim(), name.trim()).catch(notify);
}
function stacks(items) {
  const groups = new Map();
  for (const x of items) {
    const w = works.find((w) => w.id === x.target);
    if (!w || !["fav", "status", "collection"].includes(x.kind)) continue;
    const title =
      x.kind === "fav"
        ? "Favoritos"
        : x.kind === "collection"
          ? "Colección · " + x.value
          : x.value;
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(w);
  }
  return [...groups]
    .map(
      ([label, list]) =>
        `<details class="workbox"><summary>${esc(label)} · ${list.length}</summary>${list.map((w) => `<a class="item row" href="${url(w)}">${esc(w.title)} · ${esc(w.author.name)} →</a>`).join("")}</details>`,
    )
    .join("");
}
function yearStats(year) {
  const list = shelf.items
    .filter((x) => x.kind === "finished" && x.value === year)
    .map((x) => works.find((w) => w.id === x.target))
    .filter(Boolean);
  const books = list.filter((w) => w.kind === "Libro").length;
  const genres = new Map();
  for (const w of list) genres.set(w.genre, (genres.get(w.genre) || 0) + 1);
  const genre = [...genres].sort((a, b) => b[1] - a[1])[0]?.[0];
  const goal = Number(item("goal", year) || 12);
  const quotes = shelf.items.filter(
    (x) =>
      x.kind === "notes" &&
      String(new Date(Date.parse(x.updated) - 18000000).getUTCFullYear()) ===
        year,
  ).length;
  const badges = [
    list.length && "Primera lectura",
    genres.size >= 3 && "Explorador de géneros",
    list.length >= goal && "Reto cumplido",
  ].filter(Boolean);
  return {
    goal,
    total: list.length,
    lines: [
      books + " libros · " + (list.length - books) + " textos breves",
      new Set(list.map((w) => w.authorId)).size +
        " autores · " +
        list.reduce((n, w) => n + w.minutes, 0) +
        " min estimados",
      genre
        ? quotes + " citas · Género favorito · " + genre
        : "Marca obras como terminadas para empezar",
      badges.join(" · "),
    ],
  };
}
function recap(year = yearPE()) {
  const { goal, total, lines } = yearStats(year);
  return `<div class="recap"><div class="label">Mi año literario · ${year}</div><h2>${total} de ${goal} lecturas</h2><progress max="${goal}" value="${total}"></progress>${lines.map((line) => `<p>${esc(line)}</p>`).join("")}<div class="row">${year === yearPE() ? '<button data-action="a1ad531b5c63a">Editar reto</button>' : ""}<button data-action="a3c044e6b3688" data-click-args="${esc(JSON.stringify([year]))}">Descargar resumen ↓</button></div></div>`;
}
function setGoal() {
  const target = prompt(
    "¿Cuántas obras quieres terminar este año?",
    item("goal", yearPE()) || "12",
  );
  if (target) changeItem("goal", yearPE(), true, target).catch(notify);
}
function shareYear(year) {
  const { lines, total, goal } = yearStats(year),
    c = document.createElement("canvas");
  c.width = c.height = 1080;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#123f3d";
  ctx.fillRect(0, 0, 1080, 1080);
  ctx.fillStyle = "#ffcb98";
  ctx.font = "bold 32px Arial";
  ctx.fillText("NO PARA TODOS.   /   MI AÑO LITERARIO", 80, 112);
  ctx.font = "italic 180px Georgia";
  ctx.fillText(year, 76, 340);
  ctx.fillStyle = "#fff7dc";
  ctx.font = "66px Georgia";
  ctx.fillText(total + " de " + goal + " lecturas", 80, 480);
  ctx.font = "42px Georgia";
  lines.forEach((x, i) => ctx.fillText(x, 80, 630 + i * 92, 920));
  const a = document.createElement("a");
  a.download = "lecturas-" + year + ".png";
  a.href = c.toDataURL();
  a.click();
}
function libraryPlus() {
  const subs = shelf.items
    .filter((x) => x.kind === "series")
    .map((x) => ordered(x.target)[0])
    .filter(Boolean);
  return `<section class="libraryPlus"><div><h2>Mis estanterías</h2>${stacks(shelf.items) || "<p>Elige un estado de lectura o crea una colección desde cada obra.</p>"}
 ${subs.map((w) => `<a class="item row" href="#serie/${w.seriesId}">Serie · ${esc(w.series.title)} →</a>`).join("")}
 <h3>Comunidad</h3><a href="#lectores">Descubrir lectores →</a><p>Tu perfil público muestra tu nombre, estados, favoritos y colecciones. Las citas y el avance son privados.</p>
 <button class="pill" data-action="a24fcf0687e66">${shelf.publicShelf ? "Hacer privado" : "Publicar mi estantería"}</button> ${shelf.publicShelf ? `<a href="/#lector/${user.id}">Ver y compartir</a>` : ""}</div><div>${recap()}${[...new Set(shelf.items.filter((x) => x.kind === "finished" && x.value !== yearPE()).map((x) => x.value))].map((y) => recap(y)).join("")}</div></section>`;
}
function toggleShelf() {
  attempt(async () => {
    await api("visibility", { visible: !shelf.publicShelf });
    await render();
  });
}
async function readerPage(id) {
  if (!id) {
    const list = await api("readers");
    return (
      "<h1>Comunidad lectora</h1>" +
      (list
        .map(
          (x) =>
            `<a class="item row" href="#lector/${x.id}">${esc(x.name)} ${item("reader", x.id) ? "· Siguiendo" : ""} →</a>`,
        )
        .join("") || "Aún no hay perfiles públicos.")
    );
  }
  try {
    const profile = await api("readers/" + id),
      following = item("reader", id);
    return `<div class="label">Estantería pública</div><h1>${esc(profile.name)}</h1><div class="row"><button class="pill" data-action="acb7bccbb0a6e" data-click-args="${esc(JSON.stringify([id]))}">Copiar enlace</button>
 ${user && user.id !== id ? `<button class="btn" data-action="adf8b83bd48d1" data-click-args="${esc(JSON.stringify([id, !following]))}">${following ? "Dejar de seguir" : "Seguir lector"}</button><button data-action="a2a30496e26b6" data-click-args="${esc(JSON.stringify([id]))}">Recomendar obra</button>` : ""}</div>${stacks(profile.items) || "<p>Sin obras en la estantería.</p>"}`;
  } catch {
    return "Perfil privado o no disponible.";
  }
}
function recommend(id) {
  popup(
    `<h2>Recomendar una obra</h2><p>Solo reciben recomendaciones quienes te siguen.</p><select id="suggestion">${works.map((w) => `<option value="${w.id}">${esc(w.title)}</option>`).join("")}</select><button class="btn" id="sendRec">Enviar</button>`,
  );
  bindUIEvent($("#sendRec"), "click", () =>
    attempt(async () => {
      await api("recommend/" + id, { workId: $("#suggestion").value });
      popup("Recomendación registrada.");
    }),
  );
}
function thread(w, d) {
  const rows = d.responses || [];
  const message = (c) =>
    `<article class="item"><b>${esc(c.name)}</b> · ${dateLabel(c)} ${c.review ? "· Reseña" : ""}${c.spoiler ? "<details><summary>Mostrar spoiler</summary>" : ""}<p>${esc(c.body)}</p>${c.spoiler ? "</details>" : ""}${
      !c.parentId
        ? `<button data-action="a4e6592d50e7a" data-click-args="${esc(JSON.stringify([c.id]))}">Responder</button>${rows
            .filter((r) => r.parentId === c.id)
            .map(message)
            .join("")}`
        : ""
    }</article>`;
  return `<section id="discussion"><h2>Reseñas y respuestas</h2><form data-path="comments/${w.id}"><input type="hidden" name="parentId"><small id="replyLabel"></small>${user ? '<label><input type="checkbox" name="review"> Publicar como reseña</label>' : '<label>Correo privado<input type="email" name="email" required maxlength="240" autocomplete="email"></label><label class="commentTrap" aria-hidden="true">Sitio web<input name="website" tabindex="-1" autocomplete="off"></label>'}<textarea required name="body" maxlength="1200" aria-label="Tu respuesta sobre el texto" placeholder="Comparte tu opinión sobre el texto"></textarea><label><input type="checkbox" name="spoiler"> Ocultar por spoiler</label><small>Tu correo no se publicará. La editorial revisará tu respuesta antes de publicarla. No necesitas crear una cuenta.</small><button class="btn">Enviar respuesta</button></form>${rows
    .filter((x) => !x.parentId)
    .map(message)
    .join("")}</section>`;
}
function replyTo(id) {
  const f = $("#discussion form");
  f.elements.parentId.value = id;
  if (f.elements.review) {
    f.elements.review.checked = false;
    f.elements.review.disabled = !!id;
  }
  $("#replyLabel").innerHTML = id
    ? `Respondiendo al comentario · <button type="button" data-action="a994f5d6d95b8">Cancelar</button>`
    : "";
  f.elements.body.focus();
}
function contents(root) {
  for (const text of root.querySelectorAll(".prose,article.articleBody")) {
    const footnotes = new Map();
    for (const p of text.querySelectorAll("p")) {
      const mark = p.textContent.match(/^\[(\d{1,5})\] /);
      if (mark) footnotes.set(mark[1], p);
    }
    if (footnotes.size && !text.dataset.footnotes) {
      text.dataset.footnotes = "yes";
      const walker = document.createTreeWalker(text, 4),
        nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      for (const node of nodes) {
        if (node.parentElement.closest("a,button,code,pre")) continue;
        const parts = node.data.split(/(\[\d{1,5}\])/g);
        if (parts.length < 2) continue;
        node.replaceWith(
          ...parts.map((part, i) => {
            const target = footnotes.get(part.slice(1, -1));
            if (i % 2 === 0 || !target || target.contains(node)) return part;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "footlink";
            btn.textContent = part;
            bindUIEvent(btn, "click", () => {
              target.tabIndex = -1;
              target.focus();
              target.scrollIntoView({ block: "center" });
            });
            return btn;
          }),
        );
      }
    }
    const heads = [...text.querySelectorAll("h2,h3,.subhead")];
    if (!heads.length || text.querySelector(".toc")) continue;
    const toc = document.createElement("details");
    toc.className = "toc workbox";
    toc.innerHTML = "<summary>Índice de lectura</summary>";
    for (const heading of heads) {
      const b = document.createElement("button");
      b.textContent = heading.textContent;
      bindUIEvent(b, "click", () =>
        heading.scrollIntoView({ block: "center" }),
      );
      toc.append(b);
    }
    text.prepend(toc);
  }
}

function followSeries(id, on) {
  return user ? changeItem("series", id, on) : access();
}

function shelfFinder() {
  return `<section class="shelfFinder"><label for="shelfQuery">Buscar en mi biblioteca</label>
 <div class="finderInputs"><input type="search" id="shelfQuery" placeholder="Título, autor, colección, cita o nota" data-input-action="findShelf">
 <select id="shelfKind" aria-label="Filtrar mi biblioteca" data-change-action="findShelf"><option value="">Toda mi biblioteca</option><option value="fav">Guardados</option><option value="progress">En curso</option><option value="collection">Colecciones</option><option value="notes">Citas y subrayados</option><option value="finished">Terminados</option></select></div>
 <div id="shelfMatches" aria-live="polite"></div></section>`;
}
function searchShelf() {
  const q = fold($("#shelfQuery").value),
    kind = $("#shelfKind").value,
    box = $("#shelfMatches");
  if (!q && !kind) {
    box.replaceChildren();
    return;
  }
  const byId = new Map(works.map((w) => [w.id, w]));
  const groups = new Map();
  for (const row of shelf.items) {
    if (
      ![
        "fav",
        "progress",
        "status",
        "collection",
        "notes",
        "annotation",
        "finished",
      ].includes(row.kind) ||
      !byId.has(row.target)
    )
      continue;
    if (!groups.has(row.target)) groups.set(row.target, new Map());
    const entries = groups.get(row.target);
    if (!entries.has(row.kind)) entries.set(row.kind, []);
    entries.get(row.kind).push(row.value);
  }
  const hits = [];
  for (const [id, entries] of groups) {
    const w = byId.get(id),
      status = entries.get("status")?.[0],
      done = status === "Terminado",
      ongoing = entries.has("progress") && !done && status !== "Abandonado";
    if (
      kind &&
      !(kind === "progress"
        ? ongoing
        : kind === "finished"
          ? done
          : kind === "notes"
            ? entries.has("notes") || entries.has("annotation")
            : entries.has(kind))
    )
      continue;
    const fields = [
      w.title,
      w.author.name,
      w.genre,
      status,
      ...(entries.get("collection") || []),
      ...(entries.get("notes") || []),
    ];
    for (const raw of entries.get("annotation") || []) {
      const mark = JSON.parse(raw);
      fields.push(mark.quote, mark.note);
    }
    if (!fold(fields.join(" ")).includes(q)) continue;
    hits.push(
      ongoing
        ? resumeLink(w)
        : `<a class="shelfResult" href="${url(w)}"><strong>${esc(w.title)}</strong><span>${esc([w.author.name, status, entries.get("collection")?.[0]].filter(Boolean).join(" · "))}</span></a>`,
    );
  }
  box.innerHTML =
    "<p>" +
    hits.length +
    (hits.length === 1 ? " publicación" : " publicaciones") +
    "</p>" +
    hits.join("");
}
