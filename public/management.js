const initialFront = {
  label: "Selección editorial",
  heading: "Novedades",
  announcement: "",
  palette: "arena",
  count: 6,
  hero: "",
  rail: true,
  magazine: true,
};
let coverSettings = initialFront,
  frontLog = [],
  deals = [],
  ledgerRows = [],
  ledgerQuery = { filter: "", month: "", q: "", page: 1 };
const chief = () => user?.role === "SUPERADMIN";
function deskTasks(data) {
  const actions = [
    ["review", "Revisión de obras", ""],
    ["comments", "Comentarios", ""],
    ["clubs", "Mensajes de clubes", "#clubes"],
    ["payment", "Por cobrar", "#ventas/Iniciado"],
    ["delivery", "Por entregar", "#ventas/Pagado"],
    ["settlements", "Por liquidar", "#ventas/Pendiente"],
  ];
  const prefs = JSON.parse(localStorage.getItem("desk:" + user.id) || "[]");
  return `<section class="commandDesk"><div class="row between"><div class="label">Dirección editorial · ${data.live} publicaciones</div><div class="row"><a class="pill" href="#lanzamiento">Lanzamiento</a><a class="pill" href="#portada">Editar portada</a><a class="btn" href="#ventas">Ventas y regalías</a></div></div><div class="taskTiles">${actions.map(([k, name, link]) => `<a data-task="${k}" ${prefs.includes(k) ? "hidden" : ""} ${link ? `href="${link}"` : `href="#panel" data-action="acf9a65b1da13" data-click-args="${esc(JSON.stringify([k]))}"`}><b>${data[k]}</b>${name} →</a>`).join("")}</div><details><summary>Configurar accesos en este dispositivo</summary><div class="row">${actions.map(([k, name]) => `<label><input type="checkbox" data-show="${k}" data-change-action="a6e4d9849119c" ${prefs.includes(k) ? "" : "checked"}>${name}</label>`).join("")}</div></details></section>`;
}
function setTile(x) {
  const group = x.closest(".commandDesk");
  group.querySelector('[data-task="' + x.dataset.show + '"]').hidden =
    !x.checked;
  localStorage.setItem(
    "desk:" + user.id,
    JSON.stringify(
      [...group.querySelectorAll("[data-show]:not(:checked)")].map(
        (n) => n.dataset.show,
      ),
    ),
  );
}
function jumpDesk(k) {
  const target = k === "comments" ? $("#reviewComments") : $("#workFilter");
  if (k === "comments") {
    target.open = true;
    const outer = target.parentElement.closest("details");
    if (outer) outer.open = true;
  } else {
    target.value = "REVIEW";
    filterWorks();
  }
  target.scrollIntoView({ block: "start" });
}
function deskNavigation() {
  return `<nav class="deskNav" aria-label="Secciones del panel"><span class="label">Mi espacio</span>
 <button data-action="deskSection" data-target="overview">Resumen</button>
 <button data-action="deskSection" data-target="audience">Audiencia</button>
 <button data-action="deskSection" data-target="myWorks">Obras</button>
 <button class="deskMore" aria-expanded="false" aria-controls="deskLinks" data-action="deskMore">Más</button><div id="deskLinks"><a href="#mesa">Mesa editorial ↗</a><a href="#difusion">Lectores y difusión ↗</a>
 <a href="/convocatorias">Convocatorias ↗</a>${chief() ? '<a href="#ediciones">Ediciones ↗</a><a href="#clubes">Clubes ↗</a>' : ""}
 <a href="#biblioteca">Biblioteca y avisos ↗</a></div></nav>`;
}
function activityChart(rows, days = 30, now = Date.now()) {
  const byDate = new Map(rows.map((x) => [x.day, x._sum]));
  const series = Array.from({ length: days }, (_, i) => {
    const day = new Date(now - 18000000 - (days - i - 1) * 86400000)
      .toISOString()
      .slice(0, 10);
    const { reads = 0, downloads = 0 } = byDate.get(day) || {};
    return { day, reads, downloads };
  });
  const sum = (key) => series.reduce((n, x) => n + x[key], 0);
  const peak = Math.max(1, ...series.map((x) => x.reads + x.downloads));
  return `<div class="activityKey"><span>Lecturas · ${sum("reads")}</span><span>Descargas · ${sum("downloads")}</span></div>
 <div class="activityPlot" aria-hidden="true">${series.map((x) => `<div title="${x.day} · ${x.reads} lecturas · ${x.downloads} descargas"><i style="height:${(100 * x.downloads) / peak}%"></i><b style="height:${(100 * x.reads) / peak}%"></b></div>`).join("")}</div>
 <div class="row between"><small>${series[0].day}</small><small>${series.at(-1).day}</small></div>
 <details><summary>Ver datos diarios</summary><table><thead><tr><th>Fecha</th><th>Lecturas</th><th>Descargas</th></tr></thead><tbody>${series
   .reverse()
   .map(
     (x) =>
       `<tr><td>${x.day}</td><td>${x.reads}</td><td>${x.downloads}</td></tr>`,
   )
   .join("")}</tbody></table></details>`;
}
function batchTools() {
  return `<div class="row batchTools"><label><input type="checkbox" data-change-action="selectWorks" id="selectWorks"> Seleccionar página</label><output id="selectionCount" aria-live="polite">0 seleccionadas</output>
 <button disabled data-action="exportWorks" class="pill">Descargar CSV</button>
 <button disabled data-action="copyWorks" class="pill">Copiar enlaces públicos</button>
 <button disabled data-action="clearWorks">Quitar selección</button></div>`;
}
function selectedWorks() {
  return [...document.querySelectorAll("#workRows .workChoice:checked")].map(
    (el) => panelData.works[Number(el.value)],
  );
}
function updateBatch() {
  const master = $("#selectWorks");
  if (!master) return;
  const page = [
    ...document.querySelectorAll(
      "#workRows [data-work-state]:not([hidden]) .workChoice",
    ),
  ];
  const chosen = selectedWorks();
  master.disabled = !page.length;
  master.checked = page.length > 0 && page.every((x) => x.checked);
  master.indeterminate = !master.checked && page.some((x) => x.checked);
  const visible = page.filter((x) => x.checked).length;
  $("#selectionCount").textContent =
    chosen.length +
    " seleccionadas" +
    (chosen.length > visible
      ? " · " + (chosen.length - visible) + " fuera de esta página"
      : "");
  for (const b of document.querySelectorAll(".batchTools button"))
    b.disabled = !chosen.length;
  const published = chosen.filter((w) => w.state === "PUBLISHED").length;
  const copy = $('[data-action="copyWorks"]');
  copy.disabled = !published;
  copy.textContent =
    "Copiar enlaces públicos" + (published ? " (" + published + ")" : "");
}
function worksCSV(list) {
  const cell = (value) => {
    let text = String(value ?? "");
    if (/^\s*[=@+\-]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return [
    ["Título", "Autor", "Formato", "Estado", "Actualización", "Enlace público"],
    ...list.map((w) => [
      w.title,
      w.author.name,
      w.kind,
      workState(w),
      w.updated,
      w.state === "PUBLISHED" ? location.origin + url(w) : "",
    ]),
  ]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");
}
function workState(w) {
  return (
    {
      REVIEW: "En revisión",
      DRAFT: "Borrador",
      PUBLISHED: "Publicado",
      HIDDEN: "Oculto",
    }[w.state] || ""
  );
}

function filterWorks(page = 1) {
  const state = $("#workFilter").value,
    term = fold($("#workQuery").value.trim());
  const rows = [...document.querySelectorAll("[data-work-state]")];
  const order = $("#workOrder")?.value,
    container = $("#workRows");
  if (container && order !== container.dataset.order) {
    const key = order === "author" ? (w) => w.author.name : (w) => w.title;
    rows.sort((a, b) => {
      const i = +a.dataset.index,
        j = +b.dataset.index;
      if (order === "recent") return i - j;
      if (order === "old") return j - i;
      return (
        key(panelData.works[i]).localeCompare(key(panelData.works[j]), "es") ||
        i - j
      );
    });
    container.replaceChildren(...rows);
    container.dataset.order = order;
  }
  const size = 20;
  let count = 0;
  for (const row of rows) {
    const match =
      (!state || row.dataset.workState === state) &&
      fold(row.querySelector("strong").textContent).includes(term);
    row.hidden = !match || Math.floor(count / size) !== page - 1;
    if (match) count++;
  }
  updateBatch();
  $("#workCount").textContent = count + " de " + rows.length;
  const last = Math.ceil(count / size);
  const button = (n, label) =>
    '<button class="pill" data-action="workPage" data-page="' +
    n +
    '">' +
    label +
    "</button>";
  $("#workPages").innerHTML = !count
    ? '<p role="status">No hay obras con estos filtros.</p>'
    : last <= 1
      ? ""
      : '<nav class="pageLinks" aria-label="Páginas de obras">' +
        (page > 1 ? button(page - 1, "← Anterior") : "") +
        "<span>" +
        page +
        " de " +
        last +
        "</span>" +
        (page < last ? button(page + 1, "Siguiente →") : "") +
        "</nav>";
}
const pickOptions = (values, selected) =>
  values
    .map(
      ([v, label]) =>
        `<option value="${esc(v)}" ${selected === v ? "selected" : ""}>${esc(label)}</option>`,
    )
    .join("");
async function frontView() {
  frontLog = await api("front");
  return `<a href="#panel">← Mi panel</a><h1>Portada</h1><p>La versión pública cambia al pulsar Publicar portada. Puedes recuperar una versión anterior y revisarla antes de publicar.</p><div class="frontLayout"><aside><label>Versiones<select data-change-action="a94b2408503a1">${frontLog.map((x, i) => `<option value="${i}">v${x.revision} · ${localDate(x.created)}</option>`).join("")}<option value="-1">Diseño original</option></select></label><div id="frontFields">${frontFields(0)}</div></aside><div><div class="label">Vista previa</div><div class="previewScroll" tabindex="0" aria-label="Vista previa de la portada"><div id="frontPreview" inert></div></div></div></div>`;
}
function frontEditor(index) {
  $("#frontFields").innerHTML = frontFields(index);
  frontPreview();
}
function frontFields(index) {
  const x = frontLog[index]?.settings || initialFront;
  return `<form data-management="front" data-input-action="a65776db3067b"><label>Obra destacada<select name="hero">${pickOptions([["", "Destacado automático"], ...works.map((w) => [w.id, w.title + " · " + w.author.name])], x.hero)}</select></label><label>Paleta<select name="palette">${pickOptions(
    [
      ["arena", "Arena"],
      ["bosque", "Bosque"],
      ["tinta", "Tinta"],
    ],
    x.palette,
  )}</select></label><label>Lema editorial<input name="tagline" maxlength="65" value="${esc(x.tagline)}"></label><label>Presentación de la editorial<textarea name="statement" maxlength="600">${esc(x.statement)}</textarea></label><label>Antetítulo<input name="label" maxlength="45" required value="${esc(x.label)}"></label><label>Aviso opcional<textarea name="announcement" maxlength="150">${esc(x.announcement)}</textarea></label><label>Título de la sección<input name="heading" required maxlength="65" value="${esc(x.heading)}"></label><label>Máximo de libros<select name="count">${pickOptions(
    [3, 6, 9, 12].map((n) => [n, n]),
    x.count,
  )}</select></label><label><input type="checkbox" name="rail" ${x.rail ? "checked" : ""}> Cinta de titulares</label><label><input type="checkbox" name="magazine" ${x.magazine ? "checked" : ""}> Sección de revista</label><button class="btn">Publicar portada</button><output></output></form>`;
}
function readFront(f) {
  const d = new FormData(f);
  return {
    ...Object.fromEntries(d),
    rail: d.has("rail"),
    magazine: d.has("magazine"),
    count: Number(d.get("count")),
    revision: frontLog[0]?.revision || 0,
  };
}
function frontPreview() {
  const settings = readFront($("[data-management=front]"));
  $("#frontPreview").innerHTML = home(
    settings,
    Math.max(
      0,
      works.findIndex((x) => x.id === settings.hero),
    ),
  );
}
const ledgerFilters = [
  ["", "Todos los pedidos"],
  ["Iniciado", "Por cobrar"],
  ["Pagado", "Por entregar"],
  ["Entregado", "Entregados"],
  ["Pendiente", "Por liquidar"],
  ["Liquidado", "Liquidados"],
  ["Cancelado", "Cancelados"],
];
async function salesView(id) {
  if (!id && !ledgerQuery.q)
    ledgerQuery = { filter: "", month: "", q: "", page: 1 };
  if (id && ledgerFilters.some((x) => x[0] === id))
    ledgerQuery = { filter: id, q: "", month: "", page: 1 };
  const x = ledgerQuery;
  let authors = [];
  if (chief())
    [deals, authors] = await Promise.all([
      api("agreements"),
      api("ledger-authors"),
    ]);
  return `<a href="#panel">← Mi panel</a><h1>Ventas y regalías</h1>${chief() ? agreementBox() : ""}<form class="ledgerFilters" data-management="filter"><label>Buscar<input name="q" maxlength="100" placeholder="Pedido, obra o autor" value="${esc(x.q)}"></label><label>Estado<select name="filter">${pickOptions(ledgerFilters, x.filter)}</select></label>${chief() ? `<label>Escritor<select name="author">${pickOptions([["", "Todos los escritores"], ...authors.map((a) => [a.id, a.name])], x.author)}</select></label>` : ""}<label>Mes del pedido<input type="month" name="month" value="${esc(x.month)}"></label><button class="btn">Consultar</button></form><div id="ledger">${await ledgerContent()}</div>`;
}
function agreementBox() {
  const paid = works.filter((w) => w.cents);
  if (!paid.length) return "";
  return `<details class="workbox"><summary>Acuerdos de regalías</summary><p>Se aplica a pedidos nuevos. La regalía se calcula sobre el precio de venta y se redondea a céntimos. El pago al autor se realiza por fuera de la web.</p><form data-management="rate"><label>Obra<select name="work" data-change-action="adb50738001a1">${pickOptions(paid.map((w) => [w.id, w.title + " · " + w.author.name]))}</select></label><label>Porcentaje acordado<input type="number" min="0" step="0.01" max="100" name="rate" required placeholder="Sin acuerdo"></label><button class="pill">Guardar acuerdo</button><output></output></form></details>`;
}
function refreshRate(f) {
  if (!f) return;
  const d = deals.find((d) => d.workId === f.elements.work.value);
  f.elements.rate.value = d ? d.rateBps / 100 : "";
  f.querySelector("output").textContent = "";
}
function royaltyFor(o) {
  return o.rateBps == null ? null : Math.round((o.rateBps * o.cents) / 10000);
}
function orderHistory(o) {
  const d = o.delivery;
  const events = [
    ["Pedido", o.created],
    ["Cobro", o.paidAt],
    ["Último enlace", d?.issued],
    ["Último PDF servido", d?.pdfAt],
    ["Último EPUB servido", d?.epubAt],
    ["Revocación", d?.revoked],
    ["Entrega confirmada", o.deliveredAt],
    ["Liquidación", o.settled],
    ["Cancelación", o.cancelledAt],
  ];
  return (
    "<details><summary>Historial del pedido</summary><ol>" +
    events
      .filter((x) => x[1])
      .sort((a, b) => Date.parse(a[1]) - Date.parse(b[1]))
      .map(
        ([label, value]) => "<li>" + label + " · " + localDate(value) + "</li>",
      )
      .join("") +
    "</ol></details>"
  );
}
function deliveryControls(o) {
  if (!chief() || !["Pagado", "Entregado"].includes(o.status)) return "";
  const e = o.work.edition,
    d = o.delivery;
  const live =
    e?.stage === "LIVE" &&
    o.work.state === "PUBLISHED" &&
    o.work.cents > 0 &&
    o.cents > 0;
  const active =
    d &&
    !d.revoked &&
    Date.parse(d.expires) > Date.now() &&
    live &&
    d.revision === e.revision;
  const button = (action, label) =>
    `<button class="pill" data-action="deliveryLink" data-order="${esc(o.id)}" data-operation="${action}">${label}</button>`;
  if (!live || inPresale(o.work))
    return (
      (inPresale(o.work)
        ? "<small>Preventa · disponible a partir del lanzamiento</small>"
        : "<small>Entrega manual · sin edición comercial disponible</small>") +
      (d && !d.revoked && Date.parse(d.expires) > Date.now()
        ? button("revoke", "Revocar enlace")
        : "")
    );
  return (
    (active
      ? "<small>Enlace vigente hasta " +
        localDate(d.expires) +
        "</small>" +
        button("revoke", "Revocar enlace")
      : "") +
    button("issue", active ? "Regenerar enlace" : "Crear enlace de 48 h")
  );
}
async function deliveryLink(button) {
  const { order, operation } = button.dataset;
  if (
    !confirm(
      operation === "revoke"
        ? "¿Revocar el enlace de este pedido?"
        : "¿Crear un enlace privado por 48 horas? El anterior dejará de funcionar.",
    )
  )
    return;
  button.disabled = true;
  try {
    const data = await api("delivery/" + encodeURIComponent(order), {
      action: operation,
    });
    if (data.url) {
      popup(
        `<h2>Entrega privada</h2><p>Válido hasta ${localDate(data.expires)}. Copia el enlace ahora y compártelo solo con el comprador. Confirma la entrega por separado.</p><label>Enlace privado<input readonly value="${esc(data.url)}"></label><div class="row"><button class="btn" data-action="copyDelivery">Copiar enlace</button><a class="pill" rel="noopener noreferrer" target="_blank" href="https://wa.me/?text=${encodeURIComponent("Tu edición en PDF y EPUB · " + data.url)}">Compartir por WhatsApp</a></div>`,
      );
      dlg.addEventListener(
        "close",
        () =>
          dlg
            .querySelector("[data-action=copyDelivery]")
            ?.closest("div")
            ?.parentElement?.replaceChildren(),
        { once: true },
      );
    }
    await ledgerPage();
  } finally {
    button.disabled = false;
  }
}
async function ledgerContent() {
  const { total, rows, paid, due, unknown } = await api(
    "ledger?" + new URLSearchParams(ledgerQuery),
  );
  ledgerRows = rows;
  const page = ledgerQuery.page;
  const csv =
    "/api/ledger?" + new URLSearchParams({ ...ledgerQuery, report: "csv" });
  return `<div class="row between"><a class="pill" download href="${esc(csv)}">Exportar selección CSV</a><small>Por liquidar con acuerdo · ${amountPEN(due)}${unknown ? " · Sin acuerdo · " + unknown : ""}</small></div><div class="stats"><div>Pedidos<b>${total}</b></div><div>Cobrado<b>${amountPEN(paid.cents || 0)}</b></div><div>Regalías abonadas<b>${amountPEN(paid.royalty || 0)}</b></div></div>${rows.map((o, i) => `<article class="ledgerRow"><div><small>${localDate(o.created)} · ${o.preorder ? "Preventa · " : ""}${o.status}</small><h3>${esc(o.titleSnapshot || o.work.title)}</h3>${esc(o.authorSnapshot || o.work.edition?.authorName || o.work.author.name)} · ${amountPEN(o.cents)}<br><small>${esc(o.id)}</small>${orderHistory(o)}</div><div>${o.rateBps == null ? "Sin acuerdo registrado" : "Pactado · " + o.rateBps / 100 + " % · " + amountPEN(royaltyFor(o))}${o.settled ? "<p>Liquidado · " + amountPEN(o.royalty) + " · " + localDate(o.settled) + "</p>" : ""}${o.paymentRef ? "<p>Pago · " + esc(o.paymentRef) + "</p>" : ""}${o.settlementRef ? "<p>Liquidación · " + esc(o.settlementRef) + "</p>" : ""}</div><div class="row">${deliveryControls(o)}${["Pagado", "Entregado"].includes(o.status) ? `<a class="pill" href="/api/receipt/${o.id}" download>Constancia PDF</a>` : ""}${chief() ? (o.status === "Iniciado" ? ["Pagado", "Cancelado"] : o.status === "Pagado" ? ["Entregado"] : o.status === "Entregado" && !o.settled ? ["Liquidar"] : []).map((a) => `<button class="pill" data-action="aefd0147ea332" data-click-args="${esc(JSON.stringify([i, a]))}">${a}</button>`).join("") : ""}</div></article>`).join("") || "<p>Sin pedidos en esta selección.</p>"}<div class="row"><button ${page <= 1 ? "disabled" : ""} data-action="a996159a76ab9">← Anterior</button> Página ${page} <button ${page * 25 >= total ? "disabled" : ""} data-action="a76e7632f745b">Siguiente →</button></div>`;
}
async function ledgerPage(delta = 0) {
  ledgerQuery.page += delta;
  const el = $("#ledger");
  el.inert = true;
  try {
    el.innerHTML = await ledgerContent();
  } finally {
    el.inert = false;
  }
}
function orderDialog(i, action) {
  const o = ledgerRows[i],
    due = royaltyFor(o);
  popup(
    `<h2>${action}</h2><p>${esc(o.titleSnapshot || o.work.title)} · ${amountPEN(o.cents)}</p><form data-management="record" data-id="${o.id}" data-action="${action}">${action === "Liquidar" ? `<label>Importe ya abonado al autor en soles<input name="amount" type="number" required min="0" max="${o.cents / 100}" step="0.01" value="${due == null ? "" : (due / 100).toFixed(2)}"></label>` : ""}${["Pagado", "Liquidar"].includes(action) ? '<label>Referencia de operación (opcional)<input maxlength="90" name="reference"></label>' : ""}<small>Esta acción registra la operación realizada y no transfiere dinero.</small><button class="btn">Confirmar registro</button><output></output></form>`,
  );
}
async function deskSubmit(f) {
  if (f.inert) return;
  const d = new FormData(f),
    { management, id, action } = f.dataset;
  f.inert = true;
  try {
    if (management === "front") {
      await api("front", readFront(f));
      await load();
      go("inicio");
    } else if (management === "rate") {
      const work = d.get("work"),
        rateBps = Math.round(Number(d.get("rate")) * 100);
      await api("agreements/" + work, {
        rateBps,
        revision: deals.find((d) => d.workId === work)?.revision || 0,
      });
      deals = await api("agreements");
      refreshRate(f);
      f.querySelector("output").textContent =
        "Acuerdo guardado para nuevos pedidos.";
    } else if (management === "filter") {
      ledgerQuery = { ...Object.fromEntries(d), page: 1 };
      await ledgerPage();
    } else {
      const reference = d.get("reference")?.trim();
      await api((action === "Liquidar" ? "settle/" : "order/") + id, {
        reference,
        status: action,
        cents: Math.round(Number(d.get("amount")) * 100),
      });
      dlg.close();
      await ledgerPage();
    }
  } catch (e) {
    const out = f.querySelector("output");
    if (out && f.isConnected) out.textContent = e.message;
    else notify(e);
  } finally {
    f.inert = false;
  }
}

async function requestMail(f) {
  try {
    await api("email-request", { email: f.elements.email.value });
    popup(
      "Si la cuenta admite recuperación por correo, recibirás un código. Abre Recuperar acceso para usarlo.",
    );
  } catch (e) {
    notify(e);
  }
}
function launchSummary({ commerce: c, runtime: r, whatsapp }) {
  const line = (name, m) =>
    `<li>${name} · ${m.count} solicitudes · ${m.errors} errores 5xx · p95 ${m.p95 === null ? "sin datos" : m.p95 + " ms"}</li>`;
  return `<section id="launchSummary"><h2>Ventas y entregas</h2>
  <p>Hay ${c.commercial} obras de pago publicadas, sin contar demostraciones.</p>
  ${c.commercial && !whatsapp ? "<p><strong>Configura WhatsApp antes de anunciar ventas.</strong></p>" : ""}
  <ul><li><a href="#mesa">Obras de pago sin muestra · ${c.missingSample}</a></li>
  <li><a href="#ventas/Pagado">Pedidos por entregar · ${c.delivery}</a></li>
  <li><a href="#ventas/Pendiente">Entregas por liquidar · ${c.settlement}</a></li></ul>
  <p>Los recuentos excluyen demostraciones. El registro de ventas también incluye las pruebas.</p>
  <h2>Rendimiento de la API</h2><ul>${line("Toda la API", r.api)}${line("Catálogo", r.catalog)}</ul>
  <p>Últimas ${r.capacity} respuestas del proceso actual. El 95 % tardó como máximo el tiempo indicado por p95. Los datos se reinician con el servidor.</p></section>`;
}
async function launchView() {
  const d = await api("launch");
  return `<a href="#panel">← Mi panel</a><h1>Preparar lanzamiento</h1><p>Revisa los servicios y las publicaciones antes de anunciar tu editorial.</p><div class="stats">${[
    ["Catálogo real", d.real],
    ["Demostraciones públicas", d.demo],
    ["Obras en revisión", d.review],
    ["Publicaciones vencidas", d.overdue],
  ]
    .map(([k, v]) => `<div>${k}<b>${v}</b></div>`)
    .join(
      "",
    )}</div>${launchSummary(d)}<h2>Recursos y respaldos</h2><button class="pill" data-action="resourceUsage">Consultar consumo</button><div id="resourceReport" role="status"></div>
 <details class="workbox"><summary>Respaldo manual cifrado</summary><p>Guarda una copia en tu equipo con el comando de respaldo del proyecto. Para comprobarla localmente, configura BACKUP_KEY en tu terminal y ejecuta <code>node scripts/backup.mjs verify editorial.nptbackup</code>.</p><p>La verificación comprueba la clave y la integridad del archivo. Prueba la restauración en una base vacía antes de depender de la copia.</p></details><h2>Servicios</h2><p>Dirección pública · ${esc(d.publicUrl)}</p><ul>${[
   ["Token de programación externa", d.scheduler],
   ["Correo", d.mail],
   ["Google", d.google],
   ["Imágenes", d.cloudinary],
   ["WhatsApp", d.whatsapp],
 ]
   .map(([k, v]) => `<li>${k} · ${v ? "Configurado" : "Pendiente"}</li>`)
   .join(
     "",
   )}</ul><p>La configuración indica que hay credenciales. Comprueba la recepción del correo, el acceso de Google en una sesión privada y la última ejecución del programador en GitHub Actions.</p>${d.cloudinary ? '<button class="pill" data-action="testCloudImage">Subir y eliminar imagen de prueba</button>' : ""}${d.mail ? '<button class="pill" data-action="a8e7a3cf2e399">Solicitar correo de prueba a mi cuenta</button>' : ""}<div class="row"><a class="pill" href="#portada">Identidad y portada</a><a class="pill" href="#mesa">Preparar catálogo</a><a class="pill" href="/readyz">Estado del servicio</a></div><p>Los datos reales del catálogo, la verificación del remitente y el dominio deben completarse antes del anuncio público.</p>`;
}

function testLaunchMail() {
  api("email-test", { confirm: true })
    .then(() => popup("Correo de prueba solicitado"))
    .catch(notify);
}

function sendMyAlerts() {
  api("email-notifications", { confirm: true })
    .then(() => popup("Avisos enviados a tu correo"))
    .catch(notify);
}

function resourceReport(d) {
  const mb = (n) =>
    n == null
      ? "Sin datos"
      : (n / 1048576).toLocaleString("es-PE", { maximumFractionDigits: 2 }) +
        " MiB";
  const cloud = d.media;
  return `<p>Consulta del ${esc(localDate(new Date(d.at).toISOString()))}</p><ul>
 <li>Proceso de Render · ${Math.floor(d.uptime / 60)} min activo · ${mb(d.rss)} de memoria residente · ${mb(d.heap)} de memoria JavaScript usada</li>
 <li>Base PostgreSQL · ${mb(d.database)}</li>
 <li>Páginas en memoria · ${d.pages.entries} · ${mb(d.pages.bytes)} de ${mb(d.pages.maxBytes)}</li>
 <li>Archivos generados en memoria · ${d.files.entries} · ${mb(d.files.bytes)} · ${d.files.pending} en preparación</li>
 <li>Cloudinary · ${cloud ? `Almacenamiento ${mb(cloud.storage)} · transferencia ${mb(cloud.bandwidth)} · créditos ${cloud.credits ?? "sin datos"}${cloud.limit != null ? " de " + cloud.limit : ""} · consulta del ${esc(localDate(new Date(cloud.at).toISOString()))}` : "sin datos disponibles"}</li>
 </ul><p>${d.runtime.api.errors ? "Revisa los registros de Render. Se detectaron " + d.runtime.api.errors + " errores 5xx en las últimas " + d.runtime.api.count + " respuestas." : "Sin errores 5xx en las últimas " + d.runtime.api.count + " respuestas."}</p>
 <small>Los valores de memoria corresponden al proceso actual. El tamaño de la base no incluye todas las cuotas de Neon. La consulta de Cloudinary se reutiliza durante cinco minutos.</small>`;
}
async function refreshResources(btn) {
  const output = $("#resourceReport");
  btn.disabled = true;
  output.textContent = "Consultando recursos…";
  try {
    output.innerHTML = resourceReport(await api("resources"));
  } catch {
    output.textContent =
      "No se pudieron consultar los recursos. Inténtalo de nuevo.";
  } finally {
    btn.disabled = false;
  }
}
