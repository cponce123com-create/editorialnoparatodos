const amountPEN = (n) => "S/ " + (n / 100).toFixed(2);
const percentOf = (a, b) =>
  b ? Math.round((1000 * (a || 0)) / b) / 10 + " %" : "—";
const totalKey = (list, key) => list.reduce((n, row) => n + (row[key] || 0), 0);
function bars(entries) {
  const max = Math.max(...entries.map((x) => x[1]), 1);
  return (
    entries
      .map(
        ([label, value]) =>
          `<div class="barRow"><span>${esc(label)}</span><meter min="0" max="${max}" value="${value}"></meter><b>${value}</b></div>`,
      )
      .join("") || "<p>Sin actividad todavía.</p>"
  );
}
function campaignLink(c) {
  return location.origin + "/obra/" + c.workId + "?camp=" + c.id;
}
function campaignList(rows) {
  return (
    rows
      .map(
        (c) =>
          `<section class="campaign"><strong>${esc(c.label)}</strong><input readonly value="${esc(campaignLink(c))}" data-action="aabdb74506dc1"><div class="row"><button class="pill" data-action="a09563505f1ae">Copiar enlace</button><button class="pill" data-action="abcf1e5bb8b98" data-click-args="${esc(JSON.stringify([c.workId, c.id]))}">Diseñar con este QR</button></div><p>${c.visits || 0} visitas · ${c.clicks || 0} pedidos · ${c.sales || 0} ventas · ${amountPEN(c.revenue || 0)}</p></section>`,
      )
      .join("") || "<p>Crea un enlace distinto para cada red o lanzamiento.</p>"
  );
}
let dashboardDays = 30;
async function audienceView(id) {
  const mine = works.filter(
    (w) => user.role === "SUPERADMIN" || user.id === w.authorId,
  );
  let w = mine.find((x) => x.id === id);
  if (id && !w) {
    const data = await api("catalog?obra=" + encodeURIComponent(id));
    w = data.works.find((x) => x.id === id);
    if (!w) throw Error("Obra no disponible");
    mine.unshift(w);
  }
  const d = await api(
    "insights?days=" +
      dashboardDays +
      (w ? "&work=" + encodeURIComponent(w.id) : ""),
  );
  const sum = (k) => totalKey(d.daily, k);
  const metrics = [
    ["Visitas", sum("visits")],
    ["Lecturas iniciadas", sum("reads")],
    ["Lectores estimados", d.unique],
    ["Llegaron al final", percentOf(sum("completed"), sum("reads"))],
    [
      "Tiempo visible medio",
      sum("reads") ? Math.round(sum("seconds") / sum("reads")) + " s" : "—",
    ],
    ["Descargas", sum("downloads")],
    ["Acciones de compartir", sum("shares")],
    ["Clics de compra", sum("clicks")],
    ["Preventas iniciadas", sum("reservations")],
    ["Ventas confirmadas", sum("sales")],
    ["Conversión de pedidos", percentOf(sum("sales"), sum("clicks"))],
    ["Cobrado", amountPEN(sum("revenue"))],
  ];
  const daily = d.daily,
    peak = Math.max(1, ...daily.map((x) => x.reads || 0));
  const months = [...new Set(daily.map((x) => x.day.slice(0, 7)))];
  const chapters = d.works
    .filter((x) => x.seriesId)
    .sort((a, b) => (b.reads || 0) - (a.reads || 0))
    .slice(0, 10);
  const row = (x) =>
    `<tr><th>${esc(x.title)}</th><td>${x.reads || 0}</td><td>${percentOf(x.completed, x.reads)}</td><td>${x.downloads || 0}</td><td>${x.clicks || 0}</td><td>${x.sales || 0}</td><td>${amountPEN(x.revenue || 0)}</td></tr>`;
  const worksByReads = d.works
    .slice()
    .sort((a, b) => (b.reads || 0) - (a.reads || 0));
  return `<a href="#panel">← Panel editorial</a><div class="reach"><div class="label">No Para Todos · Audiencia</div><h1>Lectores y difusión</h1>
 <div class="row"><select aria-label="Elegir obra" id="analyticsWork" data-change-action="a977d0802571c"><option value="">Todas las obras</option>${mine.map((x) => `<option value="${esc(x.id)}" ${w === x ? "selected" : ""}>${esc(x.title)}</option>`).join("")}</select>
 <select aria-label="Periodo" data-change-action="aec70bf0a2ee5">${[7, 30, 90].map((n) => `<option value="${n}" ${dashboardDays === n ? "selected" : ""}>Últimos ${n} días</option>`).join("")}</select></div>
 ${w ? promotionPanel(w, d.campaigns) : "<p>Elige una obra para crear campañas, descargar el kit de prensa o configurar el lanzamiento.</p>"}
 <div class="reachStats">${metrics.map(([k, v]) => `<div><small>${k}</small><strong>${v}</strong></div>`).join("")}</div>
 <section class="reachPlot"><div class="row between"><h2>Lecturas por día</h2><span id="dayInfo">Toca una barra para ver el detalle</span></div><div class="dailyBars">${daily.map((x) => `<button title="${x.day} · ${x.reads || 0} lecturas · ${x.sales || 0} ventas" data-action="a399380854b22" style="height:${Math.max(2, (100 * (x.reads || 0)) / peak)}%"></button>`).join("")}</div>
 <div class="row between"><small>${daily[0]?.day || ""}</small><small>${daily.at(-1)?.day || ""}</small></div></section>
 <div class="reachSplit"><section><h3>Última posición alcanzada</h3>${bars(["0 – 24 %", "25 – 49 %", "50 – 74 %", "75 – 100 %"].map((x, i) => [x, sum(["first", "second", "third", "fourth"][i])]))}</section>
 <section><h3>Fuentes de visitas</h3>${bars(d.sources.map((x) => [x.source, x._count]))}</section></div>
 <h2>Comparar publicaciones</h2><div class="reachTable"><table><thead><tr><th>Obra</th><th>Lecturas</th><th>Final</th><th>Descargas</th><th>Pedidos</th><th>Ventas</th><th>Ingresos</th></tr></thead><tbody>${worksByReads.map(row).join("")}</tbody></table></div>
 <h3>Seguidores actuales · ${d.followers}</h3><p>${sum("gained")} nuevos · ${sum("lost")} dejaron de seguir</p>
 <h3>Informe por mes</h3>${months
   .map((m) => {
     const days = daily.filter((x) => x.day.startsWith(m));
     return `<div class="item">${m} · ${totalKey(days, "reads")} lecturas · ${totalKey(days, "sales")} ventas · ${amountPEN(totalKey(days, "revenue"))} · ${totalKey(days, "gained") - totalKey(days, "lost")} seguidores netos</div>`;
   })
   .join("")}
 <div class="reachSplit"><section><h3>Capítulos más leídos</h3>${bars(chapters.map((x) => [x.series.title + " · " + x.season + "." + x.episode + " " + x.title, x.reads || 0]))}</section>
 <section><h3>Fragmentos más guardados</h3>${d.quotes.map((x) => `<blockquote>${esc(x.value)}<small> · ${x.total} lectores · ${esc(d.works.find((y) => y.id === x.target)?.title)}</small></blockquote>`).join("") || "<p>Solo se muestran fragmentos públicos guardados por al menos tres cuentas.</p>"}</section></div>
 ${!w ? "<h2>Campañas</h2>" + campaignList(d.campaigns) : ""}
 <details class="workbox"><summary>Cómo se calculan los indicadores</summary><p>Días de Perú. Visitas por sesión, obra y día. Lectores estimados por navegador y autor. Una lectura llega al final al alcanzar el 95 % con cinco segundos visibles como mínimo. La última posición mide desplazamiento y no confirma abandono. Los libros de pago miden solo la muestra.</p><p>Compartir cuenta clics, no envíos confirmados. Pedidos incluye intentos de abrir WhatsApp. Ventas incluye pedidos pagados o entregados agrupados por fecha del pedido. Los seguidores corresponden al autor. Los indicadores de navegación empiezan al activar esta versión y excluyen navegadores con señales de privacidad.</p></details></div>`;
}
function promotionPanel(w, campaigns) {
  const launch = w.launch ? new Date(w.launch) : null;
  const local = launch
    ? new Date(+launch - launch.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    : "";
  return `<div class="reachSplit promotion"><section><div class="label">Estudio del autor</div><h2>${esc(w.title)}</h2>
 <div class="row"><button class="btn" data-action="aa51855fb3238" data-click-args="${esc(JSON.stringify([w.id]))}">Diseñar y descargar</button><a href="#enlaces/${w.authorId}">Página de enlaces ↗</a></div>
 <label>Personajes y temas · separados por comas<input id="tagList" value="${esc((w.tags || []).join(", "))}"></label>
 <label>Estado de ánimo<select id="moodList"><option value="">Automático según género</option>${moods.map((x) => `<option ${w.mood === x ? "selected" : ""}>${x}</option>`).join("")}</select></label>
 ${w.cents ? `<label>Lanzamiento · hora local<input type="datetime-local" id="launchDate" value="${local}"></label><small>Una fecha futura activa la preventa de este libro publicado. Su muestra seguirá visible.</small>` : ""}
 <button class="pill" data-action="a7373707c71c2" data-click-args="${esc(JSON.stringify([w.id]))}">Guardar configuración</button></section>
 <section><div class="label">Origen de las ventas</div><h3>Campañas</h3><label>Nombre de campaña<input id="campaignName" maxlength="70" placeholder="Ej. Facebook · Presentación en Lima"></label><button class="pill" data-action="a74dcc2fe7ef2" data-click-args="${esc(JSON.stringify([w.id]))}">Crear enlace medible</button>${campaignList(campaigns)}</section></div>`;
}
function savePromotion(id) {
  attempt(async () => {
    const date = $("#launchDate")?.value;
    await api("promotion/" + id, {
      tags: $("#tagList")
        .value.split(",")
        .map((x) => x.trim())
        .filter(Boolean),
      mood: $("#moodList").value,
      launch: date ? new Date(date).toISOString() : null,
    });
    await load();
    await render();
    popup("Configuración guardada.");
  });
}
function createCampaign(id) {
  attempt(async () => {
    await api("campaign/" + id, { label: $("#campaignName").value });
    await render();
  });
}
