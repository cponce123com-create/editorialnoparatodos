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
function pageLinks(page, total, action) {
  const end = Math.max(1, Math.ceil(total / 12));
  if (page === 1 && end === 1) return "";
  const link = (n, label) => {
    if (action)
      return `<button class="pill" data-action="${action}" data-page="${n}">${label}</button>`;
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
 <div class="resultsBar"><p id="hitCount" aria-live="polite">${catalogPage?.total ?? works.length} publicaciones · El tiempo en libros de pago corresponde a la muestra.</p><label class="catalogOrder">Ordenar por <select id="catalogOrder" data-change-action="a188c4cc69c1a"><option value="recent">Novedades</option><option value="relevance">Relevancia</option><option value="short">Menor duración</option><option value="title">Título A–Z</option><option value="price">Menor precio</option></select></label><div class="viewSwitch" role="group" aria-label="Vista de resultados"><button data-action="catalogLayout" aria-pressed="${!list}" data-layout="grid">Portadas</button><button data-action="catalogLayout" aria-pressed="${list}" data-layout="list">Lista</button></div></div><h2 class="srOnly">Resultados de búsqueda</h2><div id="results" class="${list ? "listView" : ""}">${cards(!catalogPage ? works.slice((page - 1) * 12, page * 12) : works)}</div>${direct ? pageLinks(page, catalogPage?.total ?? works.length) : ""}`;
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
  searchAbort;
function searchInput(page, random) {
  const mode = $("#discoverType").value;
  const data = {
    page,
    random,
    books: onlyBooks(),
    mode,
    q: $("#q").value.trim(),
    genre: $("#genre").value,
    country: $("#country").value,
    city: $("#city").value,
    duration: $("#duration").value,
    mood: $("[data-mood][aria-pressed=true]")?.dataset.mood || "",
    sort: $("#catalogOrder").value,
  };
  if (mode === "unknown") {
    const keys = (storage, prefix) =>
      Object.keys(storage)
        .filter((k) => k.startsWith(prefix))
        .map((k) => k.slice(prefix.length));
    data.known = (
      user
        ? shelf.items.filter((x) => x.kind === "follow").map((x) => x.target)
        : keys(localStorage, "follow")
    ).slice(0, 2000);
    data.seen = [
      ...new Set([
        ...keys(sessionStorage, "visit"),
        ...(user
          ? shelf.items
              .filter((x) => ["fav", "progress"].includes(x.kind))
              .map((x) => x.target)
          : [...keys(localStorage, "fav"), ...keys(localStorage, "progress")]),
      ]),
    ].slice(0, 2000);
  }
  return data;
}
function queueSearch() {
  clearTimeout(searchTimer);
  searchAbort?.abort();
  const el = $("#q");
  const sort = $("#catalogOrder");
  if (!sort.dataset.chosen)
    sort.value = el.value.trim() ? "relevance" : "recent";
  searchTimer = setTimeout(() => {
    if (el.isConnected) filter();
  }, 250);
}
async function filter(page = 1, random = false, moveFocus = false) {
  clearTimeout(searchTimer);
  const input = $("#q"),
    results = $("#results"),
    seq = ++searchSequence;
  const count = [
    ...document.querySelectorAll(".discoverFilters select"),
  ].filter((s) => s.value).length;
  $("#activeFilters").textContent = count ? "(" + count + ")" : "";
  searchAbort?.abort();
  const controller = (searchAbort = new AbortController());
  const current = () =>
    input.isConnected && seq === searchSequence && !controller.signal.aborted;
  const params = searchInput(page, random);
  results.setAttribute("aria-busy", "true");
  try {
    const { works: list, total } = await api(
      "discover",
      params,
      controller.signal,
    );
    if (!current()) return;
    if (random) {
      if (!list.length)
        return popup("No hay coincidencias. Prueba otros filtros.");
      location.assign(url(list[0]));
      return;
    }
    resetPage();
    $(".pageLinks")?.remove();
    const pages = Math.ceil(total / 12);
    const hints = new Set();
    for (const w of list)
      for (const field of [w.title, w.author.name, w.genre, w.kind])
        if (field && (w.near || fold(field).includes(fold(params.q))))
          hints.add(field);
    $("#hints").innerHTML = [...hints]
      .slice(0, 10)
      .map((t) => '<option value="' + esc(t) + '"></option>')
      .join("");
    const label = $("#hitCount");
    label.textContent =
      total +
      (total === 1 ? " publicación" : " publicaciones") +
      (list.some((w) => w.near) ? " · Incluye coincidencias aproximadas" : "") +
      (params.mode === "new" ? " · Autores con una o dos publicaciones" : "");
    results.innerHTML = list.length
      ? cards(list)
      : "<p>Prueba otro tema o quita un filtro.</p>";
    results.querySelectorAll(".card").forEach((card, i) => {
      const w = list[i];
      if (w.near || w.snippet) {
        const hint = document.createElement("small");
        hint.textContent = w.snippet || "Coincidencia aproximada";
        card.append(hint);
      }
    });
    if (pages > 1) {
      const button = (n, name) =>
        '<button class="pill" data-action="searchPage" data-page="' +
        n +
        '">' +
        name +
        "</button>";
      results.insertAdjacentHTML(
        "afterend",
        '<nav class="pageLinks" aria-label="Páginas de resultados">' +
          (page > 1 ? button(page - 1, "← Anterior") : "") +
          "<span>" +
          page +
          " de " +
          pages +
          "</span>" +
          (page < pages ? button(page + 1, "Siguiente →") : "") +
          "</nav>",
      );
    }
    if (moveFocus) {
      label.tabIndex = -1;
      label.focus();
    }
  } catch (error) {
    if (current())
      $("#hitCount").textContent =
        "No pudimos actualizar la búsqueda. Modifica un filtro o vuelve a intentarlo.";
  } finally {
    if (seq === searchSequence) results.removeAttribute("aria-busy");
  }
}
function surprise() {
  return filter(1, true);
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
