const isCurator = () => user?.role === "SUPERADMIN";
let currentFolios = [];
function folioLinks() {
  return '<div class="folioLinks"><a href="#ediciones">Ediciones y especiales ↗</a><a href="#clubes">Clubes de lectura ↗</a><a href="#lectores">Lectores ↗</a><a href="/offline.html">Sin conexión ↗</a></div>';
}
async function folioPage(route, id) {
  const list = await api("folios");
  currentFolios = list;
  const club = route === "clubes";
  const label = club ? "Clubes de lectura" : "Ediciones y especiales";
  const header = `<div class="label">Blog abierto</div><div class="row between"><h1>${label}</h1>${isCurator() ? `<button class="btn" data-action="a47d2c7b51eea" data-click-args="${esc(JSON.stringify([club]))}">${club ? "Crear club" : "Nueva edición"}</button>` : ""}</div>${folioLinks()}`;
  const selected = list.filter((x) => (x.kind === "Club") === club);
  const scores = new Map(
    selected.map((x) => [
      x.id,
      x.works.reduce((n, id) => {
        const w = works.find((w) => w.id === id);
        return (
          n +
          (w &&
          (item("fav", id) ||
            item("topic", w.genre) ||
            item("follow", w.authorId))
            ? 1
            : 0)
        );
      }, 0),
    ]),
  );
  const priority = (x) =>
    (club && item("club", x.id) ? 100 : 0) + scores.get(x.id);
  selected.sort((a, b) => priority(b) - priority(a) || b.members - a.members);
  const f = selected.find((x) => x.id === id);
  const cover = (x) => works.find((w) => w.id === x.works[0])?.cover;
  const badge = (x) =>
    `${club && item("club", x.id) ? "Mi club · " : scores.get(x.id) ? "Afín a tus lecturas · " : ""}${x.live ? "" : "Borrador · "}${x.kind} · ${x.works.length} lecturas${club ? " · " + x.members + " miembros" : ""}`;
  if (!id)
    return (
      header +
      (selected
        .map(
          (x) =>
            `<a class="folioCard" href="#${route}/${x.id}">${cover(x) ? `<img src="${esc(jacketSource(cover(x)))}" alt="${esc("Portada de " + x.title)}">` : ""}<div><small>${badge(x)}</small><h2>${esc(x.title)}</h2><p>${esc(x.intro.slice(0, 220))}</p></div></a>`,
        )
        .join("") ||
        `<p>${club ? "Aquí podrás conversar sobre las lecturas de cada club." : "Las próximas selecciones del blog aparecerán aquí."}</p>`)
    );
  if (!f) return header + "<p>Esta selección ya no está disponible.</p>";
  const picks = f.works
    .map((v) => works.find((w) => w.id === v))
    .filter(Boolean);
  const chosen = new Set(picks.map((w) => w.authorId));
  const related = works
    .filter((w) => chosen.has(w.authorId) && !f.works.includes(w.id))
    .slice(0, 4);
  const page = `<a href="#${route}">← ${label}</a><div class="folioHead"><div class="label">${badge(f)}</div><h1>${esc(f.title)}</h1><p>${esc(f.intro)}</p><div class="row">${isCurator() ? `<button class="pill" data-action="a5d325751d30e" data-click-args="${esc(JSON.stringify([f.id, club]))}">Editar selección</button>` : ""}${f.live ? `<button class="pill" data-action="abc4751cf3114">Copiar enlace</button>` : ""}</div></div><h2>${club ? "Leemos juntos" : "Índice"}</h2>${picks.map((w, i) => `<div class="row item"><strong>${i + 1}. <a href="${url(w)}">${esc(w.title)}</a></strong><a href="/autor/${w.authorId}">${esc(w.author.name)} ↗</a><small>${money(w)}</small></div>`).join("") || "<p>No hay lecturas disponibles.</p>"}`;
  const more = related.length
    ? "<h3>Más de estas voces</h3>" + cards(related)
    : "";
  if (!club) return page + more;
  const posts = await api("club/" + id),
    member = item("club", id);
  return (
    page +
    `<h2>Conversación</h2>${!f.live ? "Club sin publicar" : !user ? '<button class="btn" data-action="a7e6e22581d79">Acceder para participar</button>' : `<button class="pill" data-action="ac2ddf4095bcc" data-click-args="${esc(JSON.stringify([id, !member]))}">${member ? "Salir del club" : "Unirme al club"}</button>${member ? `<form data-new="post" data-id="${id}"><label>Tu mensaje se publicará con tu nombre después de la moderación.<textarea required name="body" maxlength="1200"></textarea></label><button class="btn">Enviar al club</button></form>` : ""}`}${posts.map((x) => `<div class="item"><strong>${esc(x.name)}</strong> · ${x.approved ? localDate(x.created) : "Pendiente de moderación"}<p>${esc(x.body)}</p>${isCurator() ? `<div class="row">${!x.approved ? `<button data-action="a7507f7dbd0e0" data-click-args="${esc(JSON.stringify([x.id]))}">Aprobar</button>` : ""}<button data-action="aaabd0b9d3b96" data-click-args="${esc(JSON.stringify([x.id]))}">Eliminar</button></div>` : ""}</div>`).join("") || "<p>Aún no hay mensajes publicados.</p>"}` +
    more
  );
}
function editFolio(id, club) {
  const f = currentFolios.find((x) => x.id === id);
  const ordered = [
    ...(f?.works || []),
    ...works.map((w) => w.id).filter((k) => !f?.works.includes(k)),
  ];
  popup(
    `<h2>${club ? "Club de lectura" : "Selección editorial"}</h2><form data-new="folio" data-id="${id || ""}" data-revision="${f?.revision || 0}"><label>Tipo<select name="kind">${(f ? [f.kind] : club ? ["Club"] : ["Edición", "Especial"]).map((k) => `<option>${k}</option>`).join("")}</select></label><label>Título<input name="title" required maxlength="120" value="${esc(f?.title)}"></label><label>Presentación<textarea name="intro" required maxlength="1200">${esc(f?.intro)}</textarea></label><strong>Índice · el primer título aporta la portada</strong><div class="folioOrder">${ordered.map((k) => `<div><label><input type="checkbox" name="works" value="${k}" ${f?.works.includes(k) ? "checked" : ""}>${esc(works.find((w) => w.id === k)?.title)}</label><button type="button" aria-label="Subir" data-action="a6f44d1b4ccf1">↑</button><button type="button" aria-label="Bajar" data-action="a309ac686bca4">↓</button></div>`).join("")}</div><label>Visibilidad<select name="live"><option value="">Borrador</option><option value="yes" ${f?.live ? "selected" : ""}>Publicar</option></select></label><button class="btn">Guardar selección</button><output></output></form>`,
  );
}
function movePick(b, n) {
  const row = b.parentElement;
  if (n < 0) row.previousElementSibling?.before(row);
  else row.nextElementSibling?.after(row);
  b.focus();
}
async function joinClub(id, join) {
  await api("club/" + id, { join, userId: user.id });
  await syncShelf();
  await render();
}
async function moderateClub(id, action) {
  if (action === "remove" && !confirm("¿Eliminar este mensaje?")) return;
  await api("club-post/" + id, { action });
  await render();
}
async function newSubmit(f) {
  const d = new FormData(f),
    { new: kind, id } = f.dataset;
  if (f.inert) return;
  f.inert = true;
  try {
    if (kind === "post") {
      await api("club/" + id, { body: d.get("body"), userId: user.id });
      f.reset();
      popup("Mensaje enviado a moderación.");
    }
    if (kind === "folio") {
      const row = await api("folios", {
        id,
        revision: Number(f.dataset.revision),
        kind: d.get("kind"),
        title: d.get("title"),
        intro: d.get("intro"),
        works: d.getAll("works"),
        live: d.has("live") && !!d.get("live"),
      });
      dlg.close();
      go((d.get("kind") === "Club" ? "clubes/" : "ediciones/") + row.id);
    }
    if (kind === "annotation")
      await saveReaderAnnotation(
        id,
        d.get("quote"),
        d.get("note"),
        false,
        Number(f.dataset.start),
        Number(f.dataset.part),
      );
  } catch (err) {
    if (f.querySelector("output"))
      f.querySelector("output").textContent = err.message;
    else notify(err);
  } finally {
    f.inert = false;
  }
}
const fonts = ["Georgia", "Lora", "Arial", "Verdana"];
function readingControls(w) {
  return `<details class="typeTools"><summary>Aa · Lectura</summary><div class="row"><button aria-label="Reducir letra" data-action="aac2fbcc94cf0">A−</button><button aria-label="Aumentar letra" data-action="af34f3728d8ea">A+</button><select aria-label="Tipografía" data-change-action="a6cf62e199878">${fonts.map((x) => `<option ${x === localStorage.nptFont ? "selected" : ""}>${x}</option>`).join("")}</select><button data-action="a4efbc5d34c8d">Interlineado</button><button data-action="readingWidth" aria-pressed="${localStorage.nptNarrow === "yes"}">Columna estrecha</button><button data-action="abfdf66ddff34">◐ Fondo</button></div></details>${!w.cents ? `<button class="pill" data-action="aac6ea1c7d511" data-click-args="${esc(JSON.stringify([w.id]))}">Guardar sin conexión</button>` : ""}`;
}
function setReading(key, value) {
  if (key === "size")
    localStorage.nptSize = Math.max(16, Math.min(34, size + value));
  if (key === "theme")
    localStorage.nptTheme =
      theme === "" ? "sepia" : theme === "sepia" ? "night" : "";
  if (key === "font") localStorage.nptFont = value;
  if (key === "line")
    localStorage.nptLine =
      localStorage.nptLine === "2.1"
        ? "1.5"
        : localStorage.nptLine === "1.5"
          ? "1.75"
          : "2.1";
  const prose = $(".essay .prose");
  if (!prose) return;
  size = Math.min(34, Math.max(16, Number(localStorage.nptSize) || 21));
  theme = ["night", "sepia"].includes(localStorage.nptTheme)
    ? localStorage.nptTheme
    : "";
  prose.closest("section").className = theme;
  prose.classList.toggle("narrowReading", localStorage.nptNarrow === "yes");
  prose.style.fontFamily = fonts.includes(localStorage.nptFont)
    ? localStorage.nptFont
    : "Georgia";
  prose.style.fontSize = size + "px";
  prose.style.lineHeight = ["1.5", "2.1"].includes(localStorage.nptLine)
    ? localStorage.nptLine
    : "1.75";
}
function myMarks(id) {
  if (user)
    return shelf.items
      .filter((x) => x.kind === "annotation" && x.target === id)
      .map((x) => JSON.parse(x.value));
  return JSON.parse(localStorage.getItem("marks:" + id) || "[]");
}
function markMenu(id, quote, note = "", start = 0, part = step) {
  popup(
    `<h2>Subrayado</h2><form data-new="annotation" data-id="${id}" data-start="${start}" data-part="${part}"><label>Fragmento<textarea name="quote" readonly>${esc(quote)}</textarea></label><label>Nota privada opcional<textarea maxlength="800" name="note">${esc(note)}</textarea></label><small>${user ? "Solo en tu cuenta" : "Solo en este navegador. Cualquiera con acceso al dispositivo podrá verla."}</small><button class="btn">Guardar subrayado</button><output></output></form>`,
  );
}
async function saveReaderAnnotation(id, quote, note, remove, start, part) {
  if (user) {
    await api("annotation/" + id, {
      userId: user.id,
      quote,
      start,
      part,
      note: note.trim(),
      remove,
    });
    await syncShelf();
  } else {
    const list = myMarks(id).filter(
      (x) => x.quote !== quote || x.start !== start || x.part !== part,
    );
    if (!remove) list.unshift({ quote, note, start, part });
    localStorage.setItem("marks:" + id, JSON.stringify(list));
  }
  dlg.close();
  if ($("#annotations")?.dataset.id === id) paintMarks(id);
}
function paintMarks(id) {
  const root = $(".essay .prose"),
    box = $("#annotations"),
    list = myMarks(id);
  root
    .querySelectorAll("mark.privateMark")
    .forEach((m) => m.replaceWith(...m.childNodes));
  root.normalize();
  box.innerHTML = list.length
    ? `<details><summary>Mis subrayados · ${list.length}</summary>${list.map((x, i) => `<blockquote>${esc(x.quote)}<p>${esc(x.note)}</p><div class="row"><button data-edit="${i}">Editar</button><button data-remove="${i}">Eliminar</button></div></blockquote>`).join("")}</details>`
    : "";
  bindUIEvent(box, "click", (e) => {
    const { edit, remove } = e.target.dataset;
    if (edit !== undefined)
      markMenu(
        id,
        list[edit].quote,
        list[edit].note,
        list[edit].start,
        list[edit].part,
      );
    if (remove !== undefined && confirm("¿Eliminar el subrayado y su nota?"))
      saveReaderAnnotation(
        id,
        list[remove].quote,
        "",
        true,
        list[remove].start,
        list[remove].part,
      );
  });
  const text = root.textContent;
  const ranges = list
    .filter((x) => x.part === step)
    .map((x) => ({
      start: text.startsWith(x.quote, x.start)
        ? x.start
        : text.indexOf(x.quote),
      x,
    }))
    .filter((y) => y.start >= 0)
    .sort((a, b) => a.start - b.start);
  let end = 0;
  const nodes = document.createTreeWalker(root, NodeFilter.SHOW_TEXT),
    segments = [];
  while (nodes.nextNode()) {
    const node = nodes.currentNode;
    segments.push({ node, start: end, end: (end += node.length) });
  }
  for (const seg of segments) {
    let last = seg.end;
    for (let i = ranges.length - 1; i >= 0; i--) {
      const { start, x } = ranges[i],
        a = Math.max(seg.start, start),
        b = Math.min(start + x.quote.length, last);
      if (b <= a) continue;
      const piece = seg.node.splitText(a - seg.start);
      piece.splitText(b - a);
      const mark = document.createElement("mark");
      mark.className = "privateMark";
      mark.title = x.note || "Editar subrayado";
      bindUIEvent(mark, "click", () =>
        markMenu(id, x.quote, x.note, x.start, x.part),
      );
      piece.replaceWith(mark);
      mark.append(piece);
      last = a;
    }
  }
}
document.addEventListener("selectionchange", () => {
  const btn = $("#markSelection"),
    root = $(".essay .prose");
  if (!btn || !root) return;
  const sel = getSelection();
  btn.hidden = true;
  if (
    !sel.rangeCount ||
    sel.isCollapsed ||
    !root.contains(sel.anchorNode) ||
    !root.contains(sel.focusNode)
  )
    return;
  const chosen = sel.getRangeAt(0);
  const quote = chosen.toString().trim();
  if (!quote || quote.length > 400) return;
  const before = chosen.cloneRange();
  before.selectNodeContents(root);
  before.setEnd(chosen.startContainer, chosen.startOffset);
  const start = before.toString().length + chosen.toString().indexOf(quote);
  btn.hidden = false;
  bindUIEvent(btn, "pointerdown", (e) => e.preventDefault());
  bindUIEvent(btn, "click", () => {
    btn.hidden = true;
    markMenu(
      btn.dataset.id,
      quote,
      myMarks(btn.dataset.id).find(
        (x) => x.quote === quote && x.start === start && x.part === step,
      )?.note,
      start,
    );
  });
});
function annotationShelf() {
  const marked = works.filter((w) => myMarks(w.id).length);
  return (
    folioLinks() +
    (marked.length
      ? "<h3>Mis subrayados</h3>" +
        marked
          .map(
            (w) =>
              `<details><summary>${esc(w.title)} · ${myMarks(w.id).length}</summary>${myMarks(
                w.id,
              )
                .map(
                  (x) =>
                    `<blockquote>${esc(x.quote)}<p>${esc(x.note)}</p></blockquote>`,
                )
                .join(
                  "",
                )}<a href="${url(w)}#leer">Abrir lectura →</a></details>`,
          )
          .join("")
      : "")
  );
}

// El índice flotante se mantiene fuera del texto para conservar las posiciones
// de los subrayados guardados y respetar los fragmentos de la muestra.
function readingBar() {
  return `<div class="readingBar" role="group" aria-label="Navegación de lectura">
 <button data-action="focusReading" aria-pressed="false">Concentración</button>
 <details class="jumpIndex" hidden><summary>Índice</summary><div></div></details>
 <span class="percentRead" aria-hidden="true">0 %</span>
 <button aria-label="Volver al título" data-action="readingTop">↑</button></div>`;
}
function jumpToText(el) {
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: "start" });
}
function setupReadingBar() {
  const drawer = $(".jumpIndex");
  if (!drawer) return;
  const headings = main.querySelectorAll(".essay .prose :is(h2,h3,.subhead)");
  for (const heading of headings) {
    const link = document.createElement("button");
    link.textContent = heading.textContent;
    bindUIEvent(link, "click", () => {
      drawer.open = false;
      jumpToText(heading);
    });
    drawer.querySelector("div").append(link);
  }
  drawer.hidden = !headings.length;
  updatePercent();
}
function toggleConcentration(button) {
  const article = button.closest(".essay");
  const before = button.getBoundingClientRect().top;
  const active = article.classList.toggle("concentrated");
  button.setAttribute("aria-pressed", String(active));
  button.textContent = active ? "Salir del modo" : "Concentración";
  const delta = button.getBoundingClientRect().top - before;
  if (delta) window.scrollBy({ top: delta, behavior: "instant" });
  updatePercent();
}
function updatePercent() {
  const p = $("#readingProgress"),
    text = $(".essay .prose");
  if (!p || !text) return;
  const rect = text.getBoundingClientRect();
  p.value = rect.height
    ? Math.max(0, Math.min(100, ((innerHeight - rect.top) * 100) / rect.height))
    : 0;
  $(".percentRead").textContent = Math.floor(p.value) + " %";
}
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || dlg.open) return;
  const drawer = $(".jumpIndex[open]");
  if (drawer) {
    drawer.open = false;
    drawer.querySelector("summary").focus();
    return;
  }
  const button = $('.concentrated [data-action="focusReading"]');
  if (button) toggleConcentration(button);
});
