const fold = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const moods = [
  "Reflexionar",
  "Debatir",
  "Reír",
  "Emocionarme",
  "Intriga",
  "Inspirarme",
];
const moodOf = (w) =>
  w.mood ||
  {
    opinion: "Reflexionar",
    panfleto: "Debatir",
    poesia: "Inspirarme",
    suspenso: "Intriga",
    humor: "Reír",
    novela: "Emocionarme",
    cuentos: "Emocionarme",
  }[fold(w.genre)] ||
  "";
function closeWord(a, b) {
  if (a === b) return true;
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (a[i] === b[i]) i++;
  if (a.length !== b.length)
    return a.length > b.length
      ? a.slice(i + 1) === b.slice(i)
      : b.slice(i + 1) === a.slice(i);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] &&
      b[i] === a[i + 1] &&
      a.slice(i + 2) === b.slice(i + 2))
  );
}
function chooseFilter(id, label, values) {
  const options = [...new Set(values.filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "es"),
  );
  return `<select id="${id}" aria-label="${label}" data-change-action="a188c4cc69c1a"><option value="">${label}</option>${options.map((v) => `<option>${esc(v)}</option>`).join("")}</select>`;
}
const onlyBooks = () =>
  (location.pathname === "/catalogo" && !location.hash.startsWith("#buscar")) ||
  location.hash.startsWith("#catalogo");
const catalogWorks = () =>
  onlyBooks() ? works.filter((w) => w.kind === "Libro") : works;
function requestedPage() {
  const n = Number(new URLSearchParams(location.search).get("pagina"));
  return Number.isSafeInteger(n) && n > 0 && n <= 100000 ? n : 1;
}
function pageLinks(page, total) {
  const end = Math.max(1, Math.ceil(total / 12));
  if (page === 1 && end === 1) return "";
  const link = (n, label) => {
    const u = new URL(location.href);
    if (n === 1) u.searchParams.delete("pagina");
    else u.searchParams.set("pagina", n);
    return (
      '<a class="pill" href="' +
      esc(u.pathname + u.search) +
      '">' +
      label +
      "</a>"
    );
  };
  return (
    '<nav class="pageLinks" aria-label="Páginas de publicaciones">' +
    (page > 1 ? link(Math.min(page - 1, end), "← Anterior") : "") +
    "<span>" +
    (page > end ? "Página sin resultados" : page + " de " + end) +
    "</span>" +
    (page < end ? link(page + 1, "Siguiente →") : "") +
    "</nav>"
  );
}
function explore() {
  let list = false;
  try {
    list = localStorage.getItem("catalogLayout") === "list";
  } catch {}
  const direct = location.pathname === "/catalogo" && !location.hash;
  const page = direct ? requestedPage() : 1;
  const works = catalogWorks();
  return `<div class="discover"><div class="label">${onlyBooks() ? "Editorial · Libros" : "Buscar en toda la web"}</div><h1>¿Qué quieres leer?</h1>
 <div class="discoverQuery"><input id="q" type="search" maxlength="100" placeholder="Título, autor, personaje o frase…" aria-label="Buscar en el catálogo" list="hints" autocomplete="off" data-input-action="af0f852c2508b"><datalist id="hints"></datalist><button class="btn" data-action="a622ed4facbff">Sorpréndeme ↗</button></div>
 <div class="row moods">${moods.map((m) => `<button class="pill" aria-pressed="false" data-mood="${m}" data-action="aa57ea39d1d7b">${m}</button>`).join("")}</div>
 <details class="filterDrawer" ${window.matchMedia?.("(max-width: 700px)").matches && !location.hash.startsWith("#catalogo/") ? "" : "open"}><summary>Filtros <span id="activeFilters"></span></summary><div class="discoverFilters">${chooseFilter(
   "genre",
   "Género",
   catalogPage?.genres ?? works.map((w) => w.genre),
 )}${chooseFilter(
   "country",
   "País",
   catalogPage?.countries ?? works.map((w) => w.author.country),
 )}${chooseFilter(
   "city",
   "Ciudad",
   catalogPage?.cities ?? works.map((w) => w.author.city),
 )}
 <select id="duration" aria-label="Duración" data-change-action="a188c4cc69c1a"><option value="">Duración</option><option value="5">Hasta 5 min</option><option value="15">6 a 15 min</option><option value="16">Más de 15 min</option></select>
 <select id="discoverType" aria-label="Mostrar" data-change-action="a188c4cc69c1a"><option value="">Todo el catálogo</option><option value="free">Solo gratis</option>${onlyBooks() ? "" : '<option value="book">Libros</option><option value="mag">Blog</option>'}<option value="new">Autores emergentes</option><option value="unknown">Autores por descubrir</option></select>
 <button data-action="ad526c7a828b5">Limpiar filtros</button></div></details></div>
 <div class="resultsBar"><p id="hitCount" aria-live="polite">${catalogPage?.total ?? works.length} publicaciones · El tiempo en libros de pago corresponde a la muestra.</p><div class="viewSwitch" role="group" aria-label="Vista de resultados"><button data-action="catalogLayout" aria-pressed="${!list}" data-layout="grid">Portadas</button><button data-action="catalogLayout" aria-pressed="${list}" data-layout="list">Lista</button></div></div><div id="results" class="${list ? "listView" : ""}">${cards(direct && !catalogPage ? works.slice((page - 1) * 12, page * 12) : works)}</div>${direct ? pageLinks(page, catalogPage?.total ?? works.length) : ""}`;
}
function moodFilter(button) {
  const pressed = button.getAttribute("aria-pressed") === "true";
  document
    .querySelectorAll("[data-mood]")
    .forEach((b) => b.setAttribute("aria-pressed", "false"));
  button.setAttribute("aria-pressed", String(!pressed));
  filter();
}
let searchTimer,
  searchSequence = 0,
  searchResults;
function filter() {
  const count = [
    ...document.querySelectorAll(".discoverFilters select"),
  ].filter((s) => s.value).length;
  $("#activeFilters").textContent = count ? "(" + count + ")" : "";
  const input = $("#q");
  if (catalogPage) {
    completeCatalog()
      .then(() => {
        if (input.isConnected) filter();
      })
      .catch(notify);
    return;
  }
  resetPage();
  $(".pageLinks")?.remove();
  const works = catalogWorks();
  const el = $("#q"),
    query = el.value.trim(),
    q = fold(query),
    words = q.split(/\s+/);
  const seq = ++searchSequence;
  clearTimeout(searchTimer);
  const mode = $("#discoverType").value,
    minutes = +$("#duration").value,
    feel = $("[data-mood][aria-pressed=true]")?.dataset.mood;
  const known = new Set(
    works
      .filter(
        (w) =>
          item("follow", w.authorId) ||
          item("progress", w.id) ||
          item("fav", w.id) ||
          sessionStorage.getItem("visit" + w.id),
      )
      .map((w) => w.authorId),
  );
  const counts = new Map();
  for (const w of works)
    counts.set(w.authorId, (counts.get(w.authorId) || 0) + 1);
  const shortlist = works.filter((w) => {
    const m = w.minutes || 1;
    return (
      (!$("#genre").value || w.genre === $("#genre").value) &&
      (!$("#country").value || w.author.country === $("#country").value) &&
      (!$("#city").value || w.author.city === $("#city").value) &&
      (!feel || feel === moodOf(w)) &&
      (!minutes ||
        (minutes === 5
          ? m <= 5
          : minutes === 15
            ? m > 5 && m <= 15
            : m > 15)) &&
      (!mode ||
        {
          free: !w.cents,
          book: w.kind === "Libro",
          mag: w.kind !== "Libro",
          new: counts.get(w.authorId) <= 2,
          unknown: !known.has(w.authorId),
        }[mode])
    );
  });
  const meta = new Map(),
    hints = new Set();
  for (const w of shortlist) {
    const fields = [
      w.title,
      w.author.name,
      w.genre,
      w.kind,
      w.series?.title,
      ...(w.tags || []),
    ].filter(Boolean);
    const index = fold([...fields, w.summary].join(" ")),
      tokens = index.split(/[^a-z0-9]+/);
    const exact = words.every((v) => index.includes(v));
    const near =
      !exact &&
      words.every(
        (v) => index.includes(v) || tokens.some((t) => closeWord(v, t)),
      );
    if (exact || near)
      meta.set(w.id, near ? 1 : fold(w.title).includes(q) ? 4 : 3);
    for (const v of fields)
      if (
        fold(v).includes(q) ||
        (near &&
          fold(v)
            .split(" ")
            .some((t) => closeWord(q, t)))
      )
        hints.add(v);
  }
  $("#hints").innerHTML = [...hints]
    .slice(0, 10)
    .map((t) => `<option value="${esc(t)}"></option>`)
    .join("");
  function show(hits = [], msg = "") {
    if (seq !== searchSequence || !el.isConnected) return;
    const snippets = new Map(hits.map((v) => [v.id, v.snippet]));
    const score = (w) => meta.get(w.id) || (snippets.has(w.id) ? 2 : 0);
    const list = shortlist.filter(score).sort((a, b) => score(b) - score(a));
    searchResults = { el, list };
    $("#hitCount").textContent =
      list.length +
      " publicaciones" +
      (mode === "new" ? " · Autores con una o dos publicaciones" : "") +
      (list.some((w) => score(w) === 1)
        ? " · Incluye coincidencias aproximadas"
        : "") +
      msg;
    $("#results").innerHTML = list.length
      ? cards(list)
      : "<p>Prueba otro tema o quita un filtro.</p>";
    $("#results")
      .querySelectorAll(".card")
      .forEach((card, i) => {
        const w = list[i],
          hint = snippets.get(w.id);
        if (hint || score(w) === 1) {
          const p = document.createElement("small");
          p.textContent = hint || "Coincidencia aproximada";
          card.append(p);
        }
      });
  }
  if (q.length < 3) return show();
  show([], " · Buscando también en textos gratuitos…");
  searchTimer = setTimeout(async () => {
    try {
      show(await api("search?q=" + encodeURIComponent(query)));
    } catch {
      show([], " · Búsqueda limitada a las fichas");
    }
  }, 280);
}
async function surprise() {
  if (catalogPage) await completeCatalog();
  const list =
    searchResults?.el === $("#q") ? searchResults.list : catalogWorks();
  if (!list.length) return popup("No hay coincidencias. Prueba otros filtros.");
  location.assign(url(list[Math.floor(Math.random() * list.length)]));
}
function personalLinks(a) {
  return `<div class="row">${(a.links || []).map((x) => `<a class="pill" href="${esc(x.href)}" target="_blank" rel="nofollow noopener">${esc(x.label)} ↗</a>`).join("")}<button class="pill" data-action="a72adc47b9c8f" data-click-args="${esc(JSON.stringify([a.id]))}">Compartir página de enlaces</button></div>`;
}
function linkPage(id) {
  const list = works.filter((w) => w.authorId === id),
    a = list[0]?.author;
  if (!a) return "Autor no disponible";
  return `<section class="linksPage">${avatar(a)}<h1>${esc(a.name)}</h1><p>${esc(a.bio)}</p><a href="/autor/${a.id}">Perfil del autor ↗</a>${a.website ? `<a href="${esc(a.website)}" rel="noopener nofollow">Web personal ↗</a>` : ""}${personalLinks(a)}${list.map((w) => `<a href="${url(w)}">${esc(w.title)} · ${money(w)}</a>`).join("")}</section>`;
}
function inPresale(w) {
  return w.cents && w.launch && Date.parse(w.launch) > Date.now();
}
function countdown(w) {
  if (!inPresale(w)) return "";
  return `<div class="countdown">Lanzamiento · ${localDate(w.launch)}<b data-countdown="${w.id}"></b><small>Reserva por WhatsApp. La entrega se coordina con la editorial.</small></div>`;
}
function tickLaunch() {
  document.querySelectorAll("[data-countdown]").forEach((el) => {
    const w = works.find((x) => x.id === el.dataset.countdown);
    const left = Math.ceil((Date.parse(w.launch) - Date.now()) / 1000);
    if (left <= 0) {
      el.parentElement.remove();
      document
        .querySelectorAll("[data-purchase]")
        .forEach(
          (btn) => (btn.textContent = "Comprar por WhatsApp · " + money(w)),
        );
      return;
    }
    el.textContent =
      Math.floor(left / 86400) +
      " días · " +
      [Math.floor(left / 3600) % 24, Math.floor(left / 60) % 60, left % 60]
        .map((x) => String(x).padStart(2, "0"))
        .join(":");
  });
}
function campaignId() {
  return new URLSearchParams(location.search).get("camp") || "";
}
function originGroup() {
  let host = "";
  try {
    host = new URL(document.referrer).hostname;
  } catch {}
  if (host === location.hostname) return "Editorial";
  if (/(^|\.)facebook\.com$/.test(host)) return "Facebook";
  if (/(^|\.)instagram\.com$/.test(host)) return "Instagram";
  if (/(^|\.)whatsapp\.com$/.test(host)) return "WhatsApp";
  if (/(^|\.)(google|bing|duckduckgo)\./.test(host)) return "Buscador";
  return host ? "Otra web" : "Directo";
}
let activeVisit;
function reportVisit(share = false) {
  const a = activeVisit;
  if (!a) return;
  const reading = !!a.text;
  if (reading) {
    const box = a.text.getBoundingClientRect();
    if (box.height > 0) {
      const percent = Math.min(
        100,
        Math.max(0, ((innerHeight - box.top) * 100) / box.height),
      );
      a.progress = Math.max(
        a.progress,
        Math.floor((a.step * 100 + percent) / a.parts),
      );
    }
  }
  const body = {
    session: a.session,
    reading,
    progress: a.progress,
    seconds: a.seconds,
    source: a.source,
    campaign: a.campaign,
    share,
  };
  fetch("/api/activity/" + a.id, {
    method: "POST",
    credentials: "same-origin",
    keepalive: true,
    headers: { "Content-Type": "application/json", "X-Editorial": "1" },
    body: JSON.stringify(body),
  }).catch(() => {});
}
function monitorWork(w, route) {
  if (!document.currentScript && !window.__trackNpt) return;
  if (activeVisit?.text) reportVisit();
  activeVisit = null;
  if (
    !w ||
    !["ficha", "leer", "continuar"].includes(route) ||
    navigator.globalPrivacyControl === true ||
    navigator.doNotTrack === "1"
  )
    return;
  const text = $(".essay .prose");
  const key = "activity:" + w.id + ":" + campaignId();
  const session = sessionStorage.getItem(key) || crypto.randomUUID();
  sessionStorage.setItem(key, session);
  const prev = Number(sessionStorage.getItem("time:" + session) || 0);
  activeVisit = {
    id: w.id,
    session,
    reading: !!text,
    text,
    step: text ? step : 0,
    parts: Number(text?.dataset.parts) || 1,
    source: originGroup(),
    campaign: campaignId(),
    progress: 0,
    seconds: prev,
  };
  reportVisit();
}
if (document.currentScript) {
  window.__trackNpt = true;
  setInterval(() => {
    tickLaunch();
    const a = activeVisit;
    if (!a?.text?.isConnected || document.hidden || a.seconds >= 14400) return;
    const box = a.text.getBoundingClientRect();
    if (box.bottom < 0 || box.top > innerHeight) return;
    a.seconds++;
    sessionStorage.setItem("time:" + a.session, String(a.seconds));
    if (a.seconds === 5 || a.seconds % 30 === 0) reportVisit();
  }, 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) reportVisit();
  });
  window.addEventListener("pagehide", () => reportVisit());
  document.addEventListener("click", (e) => {
    if (e.target.closest(".share a,.share button:not(.promote)"))
      reportVisit(true);
  });
}
