const $ = (s) => document.querySelector(s),
  main = $("main"),
  nav = $("nav"),
  dlg = $("dialog");
let dialogOpener = null,
  dialogRoute = "";
bindUIEvent(dlg, "close", () => {
  if (dlg.open) return;
  const opener = dialogOpener;
  dialogOpener = null;
  $("header .mobile")?.setAttribute("aria-expanded", "false");
  // El evento close llega después de la restauración nativa del foco.
  const active = document.activeElement;
  if (
    active &&
    active !== document.body &&
    active !== opener &&
    !dlg.contains(active)
  )
    return;
  if (
    opener?.isConnected &&
    !opener.disabled &&
    !opener.closest("[hidden],[inert]") &&
    dialogRoute === location.pathname + location.search + location.hash
  ) {
    opener.focus({ preventScroll: true });
  } else {
    const heading = main.querySelector("h1") || main;
    heading.setAttribute("tabindex", "-1");
    heading.focus({ preventScroll: true });
  }
});
function popup(html) {
  if (!dlg.open) {
    dialogOpener = document.activeElement;
    dialogRoute = location.pathname + location.search + location.hash;
  }

  dlg.innerHTML =
    '<button style="float:right;font-size:24px" aria-label="Cerrar" data-action="abb8582837aae">×</button><div style="display:grid;gap:17px;padding:14px">' +
    html +
    "</div>";
  const name =
    dlg.querySelector("h1,h2,h3")?.textContent.trim() ||
    dlg.querySelector("nav")?.getAttribute("aria-label") ||
    "Información de la editorial";
  dlg.setAttribute("aria-label", name);
  $("header .mobile")?.setAttribute(
    "aria-expanded",
    String(!!dlg.querySelector(".mobileMenu")),
  );
  hydrate(dlg);
  contents(dlg);
  if (!dlg.open) dlg.showModal();
  else dlg.querySelector("button").focus();
}
function stage(i) {
  return `<div class="stage"><div class="book"><div class="spine">${titles[i]} · NPT</div><div class="pages"></div><div class="back">${works[i].gallery?.length ? '<img class="rear" src="' + esc(works[i].gallery[0]) + '" alt="Contraportada de ' + esc(works[i].title) + '">' : ""}${esc(works[i].summary.slice(0, 130))}<b>NO PARA TODOS.</b></div><img fetchpriority="high" src="${esc(works[i].cover)}" alt="${esc(works[i].coverAlt || works[i].title)}"><div class="edge"></div></div><div class="rotate"><button data-action="adf3d3e71a888" aria-label="Portada">↶</button><input aria-label="Ángulo del libro" type="range" min="-180" max="180" data-input-action="a261e30aa993b"><button data-action="a38114af71781" style="font-size:13px">Girar libro ⟳</button></div></div>`;
}
function rotate(n) {
  angle = Math.min(180, Math.max(-180, n));
  $(".book").style.transform =
    "rotateY(" +
    angle +
    "deg) rotateZ(" +
    (Math.abs(angle) < 60 ? 2 : 0) +
    "deg)";
  const slider = $(".rotate input");
  slider.value = angle;
  slider.setAttribute(
    "aria-valuetext",
    Math.abs(angle) === 180
      ? "Contraportada"
      : angle === 0
        ? "Portada"
        : angle + " grados",
  );
}
function setup() {
  const b = $(".book");
  if (!b) return;
  rotate(28);
  bindUIEvent(b, "dragstart", (event) => event.preventDefault());
  bindUIEvent(b, "pointerdown", (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    b.setPointerCapture(e.pointerId);
    let x = e.clientX,
      a = angle;
    b.style.transition = "none";
    bindUIEvent(b, "pointermove", (f) => rotate(a + (f.clientX - x) * 1.1));
    bindUIEvent(b, "lostpointercapture", () => {
      bindUIEvent(b, "pointermove", null);
      b.style.transition = "";
    });
  });
}
function jacketSource(url) {
  return url.replace(
    /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?![a-z]{1,3}_[^/]+\/)/,
    "$1c_limit,w_520,q_auto,f_auto/",
  );
}
function openNavigation() {
  popup(
    '<div class="label">No Para Todos</div><nav class="mobileMenu" aria-label="Menú móvil">' +
      nav.innerHTML +
      '<a href="/convocatorias">Convocatorias</a></nav><div class="quickLinks"><a class="pill" href="#buscar">Buscar</a><a class="pill" href="#guardados">Guardados</a></div>',
  );
}
function about(settings = coverSettings) {
  return (
    '<section class="section split"><h2>No todos los libros son para todos. <i class="red">Algunos son para ti.</i></h2><div><p>' +
    esc(
      settings.statement ||
        "Somos una editorial independiente peruana. Acompañamos a nuevas voces a publicar sin costo y encontrar a sus primeros lectores.",
    ) +
    '</p><a class="btn" href="/publicar">Publica con nosotros ↗</a></div></section>'
  );
}
let emailRecovery = false;
let googleEnabled = false,
  toolLinks = [],
  contact,
  works = [],
  titles = [],
  user,
  featured = 0,
  angle = 28,
  theme = "",
  size = 21,
  step = 0,
  panelData,
  version = 0;
const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const money = (w) => (w.cents ? "S/ " + (w.cents / 100).toFixed(2) : "Gratis");
const url = (w) => "/obra/" + w.id;
async function api(path, data, signal) {
  const form = data instanceof FormData;
  const r = await fetch(
    "/api/" + path,
    data
      ? {
          method: "POST",
          signal,
          headers: {
            "X-Editorial": "1",
            ...(form ? {} : { "Content-Type": "application/json" }),
          },
          body: form ? data : JSON.stringify(data),
        }
      : { signal },
  );
  const body = await r.json();
  if (r.status === 401 && user && path !== "login") {
    location.replace("/");
    throw Error("Sesión caducada");
  }
  if (!r.ok) throw Object.assign(Error(body.error), { status: r.status });
  return body;
}
let blogIndex = null,
  filteredPosts = null,
  blogRequest,
  blogTimer;
let catalogPage = null,
  sessionUnavailable = false;
function setCatalog(data) {
  blogRequest?.abort();
  clearTimeout(blogTimer);
  blogIndex = data.feed || null;
  filteredPosts = null;
  catalogPage = data.pagination || null;
  works = data.works;
  coverSettings = data.front || initialFront;
  featured = Math.max(
    0,
    works.findIndex((w) => w.id === coverSettings.hero),
  );
  titles = works.map((w) => esc(w.title));
}
let scopedCatalog = "";
function scopeForRoute() {
  const { pathname, hash } = location;
  if ((pathname === "/" && !hash) || hash === "#inicio") return "ambito=inicio";
  if ((pathname === "/blog" && !hash) || hash === "#revista")
    return "ambito=blog&pagina=" + (hash ? 1 : requestedPage());
  if (hash.startsWith("#serie/"))
    return "serie=" + encodeURIComponent(hash.slice(7));
  if (
    pathname.startsWith("/obra/") &&
    (!hash || hash === "#leer" || hash === "#continuar")
  )
    return "obra=" + encodeURIComponent(pathname.slice(6));
  if (pathname.startsWith("/autor/") && !hash)
    return (
      "autor=" +
      encodeURIComponent(pathname.slice(7)) +
      "&pagina=" +
      requestedPage()
    );
  return "";
}
let catalogRequest;
async function completeCatalog() {
  if (!catalogPage) return;
  const page = catalogPage;
  catalogRequest ??= api("catalog").finally(() => {
    catalogRequest = null;
  });
  const data = await catalogRequest;
  if (page === catalogPage) setCatalog(data);
}
async function load(initial = false) {
  const globalSearch = location.hash === "#buscar";
  const paged =
    (location.pathname === "/catalogo" && !location.hash) ||
    location.hash.startsWith("#catalogo") ||
    globalSearch;
  const scope = scopeForRoute();
  const path = scope
    ? "catalog?" + scope
    : paged
      ? "catalog?pagina=" +
        (location.hash ? 1 : requestedPage()) +
        (globalSearch ? "&ambito=todo" : "")
      : "catalog";
  const [data, session] = await Promise.all([
    api(path),
    api(
      "session",
      undefined,
      initial && (!location.hash || location.hash === "#leer")
        ? AbortSignal.timeout?.(10000)
        : undefined,
    ).catch((err) => {
      if (!initial || (location.hash && location.hash !== "#leer")) throw err;
      return null;
    }),
  ]);
  scopedCatalog = scope;
  sessionUnavailable = !session;
  setCatalog(data);
  emailRecovery = !!data.emailRecovery;
  googleEnabled = !!data.google;
  document.querySelector(".logo small").textContent =
    coverSettings.tagline || "EDITORIAL INDEPENDIENTE";
  user = session?.user;
  contact = data.contact;
  toolLinks = data.tools || [];

  if (user?.requiresMfa) {
    shelf = { items: [], alerts: [], notify: false };
    accountLabel();
  } else await syncShelf();
}
let shelf = { items: [], alerts: [], notify: true },
  syncId = 0;
function item(kind, target) {
  if (!user) return localStorage.getItem(kind + target);
  const rows = shelf.items.filter(
    (x) => x.kind === kind && x.target === target,
  );
  if (kind === "notes") return JSON.stringify(rows.map((x) => x.value));
  return rows.length ? rows[0].value || "1" : null;
}
function accountLabel() {
  const count = shelf.alerts.filter((x) => !x.seen).length;
  $(".actions button").textContent = user
    ? (user.role === "READER" ? "Biblioteca" : "Mi panel") +
      (count ? " · " + count : "")
    : "Acceder";
}
async function syncShelf(conditional = false) {
  const current = ++syncId;
  const next = user
    ? await api(
        conditional && shelf.revision
          ? "library?revision=" + encodeURIComponent(shelf.revision)
          : "library",
      )
    : { items: [], alerts: [], notify: true };
  if (current !== syncId) return;
  if (user && next.userId !== user.id) return location.reload();
  if (next.unchanged) return;
  shelf = next;
  accountLabel();
}
async function changeItem(kind, target, on, value = "", redraw = true) {
  if (!user) {
    if (!on) localStorage.removeItem(kind + target);
    else if (kind === "notes")
      localStorage.setItem(
        kind + target,
        JSON.stringify([
          ...new Set([...JSON.parse(item(kind, target) || "[]"), value]),
        ]),
      );
    else localStorage.setItem(kind + target, value || "1");
  } else {
    await api("library", { userId: user.id, kind, target, on, value });
    await syncShelf();
  }
  if (redraw) render();
}
async function importGuest() {
  if (
    !confirm(
      "¿Copiar a tu cuenta los guardados, autores seguidos y citas de este navegador? Las copias locales seguirán aquí.",
    )
  )
    return;
  const authors = new Set();
  for (const w of works) {
    authors.add(w.authorId);
    if (localStorage.getItem("fav" + w.id))
      await api("library", {
        userId: user.id,
        kind: "fav",
        target: w.id,
        on: true,
      });
    for (const v of JSON.parse(localStorage.getItem("notes" + w.id) || "[]"))
      await api("library", {
        userId: user.id,
        kind: "notes",
        target: w.id,
        on: true,
        value: v,
      });
  }
  for (const target of authors)
    if (localStorage.getItem("follow" + target))
      await api("library", {
        userId: user.id,
        kind: "follow",
        target,
        on: true,
      });
  await syncShelf();
  render();
  popup("Biblioteca importada.");
}
function register() {
  popup(
    '<h2>Cuenta de lector</h2><p>Sincroniza tus lecturas entre dispositivos. También puedes seguir leyendo sin cuenta.</p><form data-path="register">' +
      input("name", "Nombre o seudónimo") +
      input("email", "Correo", "", "email") +
      input("password", "Contraseña · 14 a 200 caracteres", "", "password") +
      '<button class="btn">Crear cuenta</button></form><button data-action="a7e6e22581d79">Ya tengo cuenta</button>',
  );
}
async function recover() {
  popup(
    "<h2>Recuperar acceso</h2>" +
      googleButton() +
      "<small>Usa tu código de respaldo de un solo uso.</small>" +
      '<form data-path="recover">' +
      input("email", "Correo", "", "email") +
      (emailRecovery
        ? '<button type="button" data-action="ad201b1be2ec1">Enviar código a mi correo</button>'
        : "") +
      input("code", "Código de recuperación") +
      input(
        "password",
        "Nueva contraseña · 14 a 200 caracteres",
        "",
        "password",
      ) +
      '<button class="btn">Restablecer contraseña</button></form>',
  );
}
function showCode(code) {
  popup(
    '<h2>Guarda tu código</h2><p>Este código permite recuperar tu cuenta una sola vez. Guárdalo en privado. No volverá a mostrarse.</p><code class="backup">' +
      esc(code) +
      '</code><button class="pill" data-action="a2d28606f2234">Copiar código</button><button class="btn" data-action="a0b320e1466cf">' +
      (user ? "Ir a mi biblioteca" : "Iniciar sesión") +
      "</button>",
  );
}
function newBackup() {
  popup(
    '<h2>Nuevo código</h2><p>El anterior dejará de funcionar.</p><form data-path="backup">' +
      input("current", "Contraseña actual", "", "password") +
      '<button class="btn">Generar código</button></form>',
  );
}
function suggestions(list, unreadOnly = false) {
  const signals = new Map();
  if (user)
    for (const x of shelf.items)
      signals.set(x.kind + ":" + x.target, x.value || "1");
  const get = (kind, id) =>
    user ? signals.get(kind + ":" + id) : item(kind, id);
  const genres = new Map(),
    authors = new Map(),
    tags = new Map();
  const bump = (map, k) => map.set(k, (map.get(k) || 0) + 1);
  for (const x of works) {
    if (!(
      get("fav", x.id) ||
      get("progress", x.id) ||
      get("notes", x.id) ||
      get("status", x.id) === "Terminado"
    ))
      continue;
    bump(genres, x.genre);
    bump(authors, x.authorId);
    for (const tag of x.tags || []) bump(tags, tag);
  }
  const rows = [];
  for (const w of list) {
    const status = get("status", w.id);
    if (
      unreadOnly &&
      (get("fav", w.id) ||
        get("progress", w.id) ||
        ["Terminado", "Abandonado"].includes(status))
    )
      continue;
    const tag = w.tags?.find((t) => tags.has(t));
    const reasons = [
      [status === "Quiero leer" ? 16 : 0, "En tu lista de pendientes"],
      [get("follow", w.authorId) ? 12 : 0, "Sigues a " + w.author.name],
      [get("topic", w.genre) ? 10 : 0, "Elegiste " + w.genre],
      [
        Math.min(8, (authors.get(w.authorId) || 0) * 4),
        "Más de " + w.author.name,
      ],
      [
        Math.min(7, (genres.get(w.genre) || 0) * 3),
        "Por tus lecturas de " + w.genre,
      ],
      [tag ? 5 : 0, "Tema en común · " + tag],
    ];
    const score =
      reasons.reduce((n, [value]) => n + value, 0) +
      (w.score || 0) / 6 +
      Number(!!w.featured);
    const reason = reasons.sort((a, b) => b[0] - a[0])[0];
    rows.push({
      work: w,
      score,
      reason: reason[0]
        ? reason[1]
        : w.featured
          ? "Selección editorial"
          : "Para explorar",
      personal: !!reason[0],
    });
  }
  return rows.sort((a, b) => b.score - a.score);
}
function rank(list) {
  return suggestions(list).map((x) => x.work);
}
function variety(rows, limit) {
  const authors = new Set(),
    first = [],
    rest = [];
  for (const row of rows) {
    const id = row.work.authorId;
    if (authors.has(id)) rest.push(row);
    else {
      authors.add(id);
      first.push(row);
    }
    if (first.length === limit) break;
  }
  return first.concat(rest).slice(0, limit);
}
function relatedWorks(w) {
  const list = works.filter(
    (x) =>
      x.id !== w.id &&
      !["Terminado", "Abandonado"].includes(item("status", x.id)),
  );
  const matches = suggestions(list)
    .map((row) => {
      const x = row.work;
      const tag = x.tags?.some((t) => w.tags?.includes(t));
      const weight =
        (x.authorId === w.authorId ? 6 : 0) +
        (x.genre === w.genre ? 5 : 0) +
        (tag ? 4 : 0) +
        (x.kind === w.kind ? 1 : 0);
      return { ...row, weight };
    })
    .filter((x) => x.weight)
    .sort((a, b) => b.score + b.weight - (a.score + a.weight));
  return variety(matches, 3).map((row) => row.work);
}
function recommendedCards(rows) {
  return cards(
    rows.map((x) => x.work),
    new Map(rows.map((x) => [x.work.id, x.reason])),
  );
}
function homePicks() {
  const rows = variety(
    suggestions(works, true).filter((x) => x.personal),
    3,
  );
  const current = works
    .filter(
      (w) =>
        item("progress", w.id) &&
        !["Terminado", "Abandonado"].includes(item("status", w.id)),
    )
    .slice(0, 3);
  if (!rows.length && !current.length) return "";
  return (
    '<section class="wrap homePicks"><div class="label">Tu espacio de lectura</div>' +
    (current.length
      ? "<h2>Continúa leyendo</h2>" + current.map(resumeLink).join("")
      : "") +
    (rows.length ? "<h2>Elegido para ti</h2>" + recommendedCards(rows) : "") +
    "</section>"
  );
}
function resumeLink(w) {
  const percent = Math.min(
    100,
    Math.max(0, Number(item("progress", w.id)?.split(":")[1]) || 0),
  );
  return `<a class="resumeLink" href="${url(w)}#continuar"><span>${esc(w.title)}<small>${esc(w.author.name)}</small></span><progress aria-label="Progreso de lectura" max="100" value="${percent}"></progress><span>${percent} % →</span></a>`;
}
async function alerts(data) {
  await api("alerts", data);
  await syncShelf();
  render();
}
let listRequest;
async function openReadingList(kind, page = 1) {
  listRequest?.abort();
  const request = (listRequest = new AbortController());
  const history = kind === "progress";
  const title = history
    ? "Historial de lectura"
    : "Novedades de autores que sigues";
  popup(
    "<h2>" +
      title +
      "</h2><div class='readingList' role='status'>Cargando…</div>",
  );
  const target = $(".readingList");
  try {
    const data = await api(
      "reading-list?kind=" + kind + "&pagina=" + page,
      undefined,
      request.signal,
    );
    if (!target.isConnected || request.signal.aborted || !dlg.open) return;
    if (data.userId !== user?.id) return location.reload();
    target.innerHTML =
      data.entries
        .map((w) => {
          const resume = history && item("status", w.id) !== "Terminado";
          return `<article class="item"><a href="${esc(url(w))}${resume ? "#continuar" : ""}"><strong>${esc(w.title)}</strong></a><small>${esc(w.genre)} · ${dateLabel(w)}</small><a href="/autor/${esc(w.authorId)}">${esc(w.author)}</a></article>`;
        })
        .join("") ||
      (history
        ? "Tu historial aparecerá al guardar tu avance."
        : "Sigue a un autor para ver sus publicaciones aquí.");
    target.insertAdjacentHTML(
      "beforeend",
      pageLinks(
        data.page,
        data.total,
        history ? "historyPage" : "followingPage",
      ),
    );
  } catch (e) {
    if (!request.signal.aborted) target.textContent = e.message;
  }
}
function libraryView() {
  const topics = [...new Set(works.map((w) => w.genre))];
  const saved = works.filter((w) => item("fav", w.id));
  const recs = variety(suggestions(works, true), 6);
  const follows = [
    ...new Map(
      works.filter((w) => followed(w.authorId)).map((w) => [w.authorId, w]),
    ).values(),
  ];
  const reading = shelf.items
    .filter((x) => x.kind === "progress")
    .map((x) => works.find((w) => w.id === x.target))
    .filter(Boolean);
  const citations = works.filter((w) => JSON.parse(item("notes", w.id)).length);
  const unread = shelf.alerts.filter((x) => !x.seen).length;
  return `<div class="shelf"><div class="row between"><div class="label">Mi biblioteca</div><div class="row"><a href="#mesa">Mis manuscritos</a><a href="/convocatorias">Convocatorias</a><button data-action="a5da38a476728">↻ Sincronizar</button>${user.role !== "READER" ? '<a href="#panel">Panel editorial</a>' : ""}<button data-action="ab079fbffe9c9">Cerrar sesión</button></div></div><h1>Hola, ${esc(user.name)}</h1>${shelfFinder()}${libraryPlus()}
 <div class="columns"><section><h2>Para ti</h2><p>Elige tus temas. También usamos tus guardados, citas, lecturas y autores seguidos para ordenar las sugerencias.</p><div class="row interests">${topics.map((t, i) => `<button class="pill" aria-pressed="${!!item("topic", t)}" data-action="af0f132d6425f" data-click-args="${esc(JSON.stringify([i]))}">${item("topic", t) ? "✓ " : ""}${esc(t)}</button>`).join("")}</div>
 ${recs.length ? recommendedCards(recs) : "<p>Ya exploraste el catálogo. Pronto habrá nuevas lecturas.</p>"}
 <div class="row between"><h3>Continuar leyendo</h3><button class="pill" data-action="historyPage">Historial de lectura</button></div>${
   reading
     .filter((w) => !["Terminado", "Abandonado"].includes(item("status", w.id)))
     .map(resumeLink)
     .join("") || "<p>Tu avance aparecerá al leer.</p>"
 }
 <h3>Guardados · ${saved.length}</h3>${saved.length ? cards(saved) : '<a href="/blog">Explorar el blog →</a>'}
 ${annotationShelf()}<h3>Mis citas</h3>${citations.map((w) => '<a href="' + url(w) + '">' + esc(w.title) + "</a>" + notes(w.id)).join("") || "<p>Selecciona un fragmento al leer y pulsa Guardar cita.</p>"}</section>
 <section class="accountSidebar" aria-label="Avisos y cuenta"><h3>Avisos · ${unread}</h3>${emailRecovery ? '<button data-action="a7659c397da4a">Recibir avisos pendientes por correo</button>' : ""}<button class="follow" data-action="aa2d165ff2687" data-click-args="${esc(JSON.stringify([!shelf.notify]))}">${shelf.notify ? "Pausar avisos" : "Activar avisos"}</button> ${unread ? '<button class="mark" data-action="a80bd8005fbef">Marcar como leídos</button>' : ""}
 ${shelf.alerts.map((x) => `<a class="notice" href="${works.some((w) => w.id === x.workId) ? "/obra/" + x.workId : "#mesa"}">${x.seen ? "" : "● "}${esc(x.message)}<small>${dateLabel(x)}</small></a>`).join("") || "<p>Aquí verás nuevas publicaciones de los autores que sigues y respuestas aprobadas.</p>"}
 <h3>Siguiendo</h3><button class="pill" data-action="followingPage">Novedades de autores que sigues</button>${follows.map((w) => '<div class="row voices">' + byline(w) + followButton(w.authorId) + "</div>").join("") || '<a href="/autores">Descubrir autores →</a>'}
 <h3>Cuenta</h3><div class="accountTools"><button data-action="a4baa4430e324">Autenticación de dos factores</button>${user.googleLinked ? "Google vinculado ✓" : googleEnabled ? '<button data-action="a654aac16e237">Vincular Google</button>' : ""}${user.googleOnly ? "<small>Gestiona tu acceso desde Google.</small>" : '<button data-action="ad9c4f4ef340b">Cambiar contraseña</button><button data-action="a07c15a08ed7b">Nuevo código de respaldo</button>'}<button data-action="aeba8db1b5e89">Importar lecturas de este navegador</button></div></section></div></div>`;
}
async function refreshLibrary() {
  await load();
  await render();
}
function chooseTopic(i) {
  const t = [...new Set(works.map((w) => w.genre))][i];
  return changeItem("topic", t, !item("topic", t));
}
let saveLater;
function storePosition() {
  clearTimeout(saveLater);
  const text = $("main .essay .prose"),
    w = works.find((x) => url(x) === location.pathname);
  if (!user || !text || !w) return;
  const rect = text.getBoundingClientRect();
  if (rect.top > innerHeight) return;
  const percent = Math.max(
    0,
    Math.min(100, Math.round(((innerHeight - rect.top) / rect.height) * 100)),
  );
  const pos = step + ":" + percent;
  if (pos === item("progress", w.id)) return;
  const uid = user.id;
  saveLater = setTimeout(() => {
    if (user?.id === uid && text.isConnected)
      changeItem("progress", w.id, true, pos, false);
  }, 1100);
}
window.addEventListener("scroll", storePosition, { passive: true });
document.addEventListener("visibilitychange", () => {
  if (
    !document.hidden &&
    user &&
    ["#biblioteca", "#guardados", "#revista", ""].includes(location.hash) &&
    !dlg.open &&
    !$(".essay")
  )
    refreshLibrary();
});

function googleButton() {
  return googleEnabled
    ? '<button class="pill google" data-action="a346398318240">Continuar con Google</button>'
    : "";
}
async function startGoogle() {
  location.assign((await api("google", {})).url);
}
function linkGoogle() {
  popup(
    '<h2>Vincular Google</h2><p>Selecciona la cuenta de Google con el mismo correo de tu cuenta editorial.</p><form data-path="google">' +
      input("current", "Contraseña actual", "", "password") +
      '<button class="btn">Vincular Google</button></form>',
  );
}
function access() {
  if (user) return go(user.role === "READER" ? "biblioteca" : "panel");
  popup(
    "<h2>Acceder</h2>" +
      googleButton() +
      '<form data-path="login">' +
      input("email", "Correo", "", "email") +
      input("password", "Contraseña", "", "password") +
      '<button class="btn">Entrar</button></form>' +
      (emailRecovery
        ? '<button class="pill" data-action="a78bf75abd1eb">Crear cuenta de lector</button>'
        : "") +
      '<button data-action="afd028cf7e457">Olvidé mi contraseña</button>',
  );
}
function go(route) {
  if (location.hash === "#" + route) render();
  else location.hash = route;
}
function notify(err) {
  popup("<p>" + esc(err.message) + "</p>");
}
bindUIEvent(window, "unhandledrejection", (e) => notify(e.reason));
function cards(list, reasons) {
  return list.length
    ? '<div class="grid">' +
        list
          .map(
            (w) =>
              `<a class="card" href="${url(w)}"><img loading="lazy" decoding="async" src="${esc(jacketSource(w.cover))}" alt="${esc(w.coverAlt || w.title)}">${reasons?.has(w.id) ? '<span class="whyPick">' + esc(reasons.get(w.id)) + "</span>" : ""}<span class="cardGenre">${esc(w.genre)}</span><h3>${esc(w.title)}</h3><span class="cardAuthor">${esc(w.author.name)}</span><p class="cardPrice">${money(w)}</p></a>`,
          )
          .join("") +
        "</div>"
    : "<p>Todavía no hay publicaciones en esta selección.</p>";
}
function tile(w) {
  return `<a class="story" href="${url(w)}"><figure><img loading="lazy" decoding="async" src="${esc(jacketSource(w.cover))}" alt="${esc(w.coverAlt || "Portada de " + w.title)}"></figure><span class="label">${esc(w.kind)}</span><h3>${esc(w.title)}</h3>${esc(w.author.name)} · Gratis ↗</a>`;
}
const books = () => works.filter((w) => w.kind === "Libro"),
  mag = () => works.filter((w) => w.kind !== "Libro");
function sectionSwitch(active) {
  return `<div class="sectionSwitch" role="group" aria-label="Secciones"><a href="/"${active === "editorial" ? ' aria-current="page"' : ""}>Editorial</a><a href="/blog"${active === "revista" ? ' aria-current="page"' : ""}>Revista</a></div>`;
}
function homeSide() {
  return '<div class="homeSide"><section class="callCard"><h2>¿Tienes un manuscrito en el cajón?</h2><a href="/publicar">Publica sin costo ↗</a></section><section class="ideaCard"><span class="label">Nuestra idea</span><p>No todos los libros son para todos. Algunos son para ti.</p></section></div>';
}
function surprise() {
  if (works.length < 2) return;
  slide(1 + Math.floor(Math.random() * (works.length - 1)));
  main.querySelector('.hero [data-action="surprise"]')?.focus({
    preventScroll: true,
  });
}
async function firstLine() {
  const w = works[featured],
    box = main.querySelector(".hero .firstLine");
  if (!w || !box) return;
  const data = await api("read/" + w.id);
  const line = String(data.content || "")
    .split("\n")
    .map((x) => x.replace(/^[#>*\s-]+|\*+/g, "").trim())
    .find(Boolean);
  box.textContent = line
    ? line.slice(0, 280)
    : "Abre la ficha para leer más sobre esta obra.";
  box.hidden = false;
}
function toggleTheme() {
  const root = document.documentElement;
  const theme = root.dataset.theme === "day" ? "night" : "day";
  root.dataset.theme = theme;
  try {
    localStorage.setItem("nptTheme", theme);
  } catch {}
}
function heroMarkup(settings, i) {
  const w = works[i];
  return `<section class="hero v2 tint-${i % 6} tone-${settings.palette}"><div class="vista" aria-hidden="true"><svg viewBox="0 0 220 100"><path d="M7 60q15 2 22 11q3-8 18-12q-12 8-17 18Q16 64 7 60M58 25q23 0 34 13q9-13 36-16q-23 8-35 25Q79 30 58 25M142 65q13 1 18 9q8-8 21-8q-12 4-21 13q-6-9-18-14"/></svg></div><div class="copy"><div class="label">${esc(settings.label)} · ${esc(w.genre)}</div><h1>${titles[i]}</h1><a class="author" href="/autor/${w.authorId}">${esc(w.author.name)}</a><p>${esc(w.summary.slice(0, 200))}</p><div class="row"><a class="btn" href="${url(w)}#leer">${w.cents ? "Leer muestra" : "Leer gratis"}</a><a class="pill" href="${url(w)}">Ver ficha ↗</a></div><div class="row extras"><button type="button" class="pill" data-action="firstLine">Leer la primera línea</button><button type="button" class="pill" data-action="surprise">Sorpréndeme</button></div><blockquote class="firstLine" aria-live="polite" hidden></blockquote><div class="row controls" role="group" aria-label="Publicaciones destacadas"><button class="circle" aria-label="Anterior destacado" data-action="af047de59e0e4">←</button><button class="circle" aria-label="Siguiente destacado" data-action="a44f9ee2a0f03">→</button><span aria-live="polite">${String(i + 1).padStart(2, "0")} / ${String(works.length).padStart(2, "0")}</span><div class="line"><div style="width:${(100 * (i + 1)) / works.length}%"></div></div></div></div>${w.kind === "Libro" ? stage(i) : '<img style="width:100%;padding:25px" src="' + esc(w.cover) + '" alt="' + esc(w.coverAlt || "Portada de " + w.title) + '">'}</section>`;
}
function home(settings = coverSettings, index = featured) {
  const list = books(),
    m = mag(),
    w = works[index] || list[0];
  if (!w)
    return (
      about() +
      '<section class="wrap"><h2>Próximas publicaciones</h2><p>Estamos preparando nuestra primera selección de lecturas.</p></section>'
    );
  const i = works.indexOf(w),
    links = m
      .slice(0, 12)
      .map(
        (x) => `<a href="${url(x)}">　✳　${esc(x.title)} · Lectura libre　</a>`,
      )
      .join("");
  return `${settings.announcement ? '<div class="homeNotice">' + esc(settings.announcement) + "</div>" : ""}${sectionSwitch("editorial")}${heroMarkup(settings, i)}${homeSide()}${settings.rail && links ? '<div class="newsStrip"><button class="railToggle" data-action="toggleRail" aria-label="Pausar novedades">Ⅱ</button><div class="rail"><span>' + links + '</span><span aria-hidden="true" inert>' + links + "</span></div></div>" : ""}<section class="wrap newBooks"><div class="row between"><h2>${esc(settings.heading)}</h2><a href="/catalogo">Catálogo completo →</a></div><div class="genreTrail">${[
    ...new Set(list.map((x) => x.genre)),
  ]
    .slice(0, 8)
    .map((g) => `<a href="#catalogo/${encodeURIComponent(g)}">${esc(g)}</a>`)
    .join(
      "",
    )}</div>${cards(list.slice(0, settings.count))}</section>${settings === coverSettings ? homePicks() : ""}${settings.magazine && m.length ? '<section class="dark"><div class="row between"><h2>Blog abierto</h2><a href="/blog">Ver blog →</a></div><div class="stories">' + m.slice(0, 4).map(tile).join("") + "</div></section>" : ""}${folioLinks()}${about(settings)}`;
}
function slide(d) {
  const hero = main.querySelector(".hero");
  if (!hero || !works.length) return;
  const focus = hero.contains(document.activeElement)
    ? document.activeElement.dataset.action
    : null;
  featured = (featured + d + works.length) % works.length;
  hero.outerHTML = heroMarkup(coverSettings, featured);
  setup();
  if (focus)
    main
      .querySelector('.hero [data-action="' + focus + '"]')
      ?.focus({ preventScroll: true });
  const announcement = document.getElementById("routeAnnouncement");
  if (announcement)
    announcement.textContent =
      works[featured].title + " · " + (featured + 1) + " de " + works.length;
}
function share(w) {
  const u = location.origin + url(w);
  return `<div class="row share"><a class="pill" rel="noopener" target="_blank" href="https://wa.me/?text=${encodeURIComponent(w.title + " " + u)}">WhatsApp ↗</a><a class="pill" rel="noopener" target="_blank" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}">Facebook ↗</a><button class="pill" data-action="acb30ff93c8b3" data-click-args="${esc(JSON.stringify([u]))}">Copiar enlace</button><button class="pill promote" data-mousedown-action="abd918239af80" data-action="aa51855fb3238" data-click-args="${esc(JSON.stringify([w.id]))}">Crear para redes</button></div>`;
}
function leeGuide(id) {
  const w = works.find((x) => x.id === id);
  if (!w || w.cents) return;
  popup(
    `<div class="label">Lee.pe · Android</div><h2>${esc(w.title)}</h2><p>Elige EPUB para ajustar la letra o PDF para conservar la página.</p><div class="row"><a class="btn" href="/api/epub/${id}" download>Descargar EPUB</a><a class="pill" href="/api/pdf/${id}" download>Descargar PDF</a></div><ol><li>Abre Lee.pe y elige importar desde tu biblioteca.</li><li>En Descargas, selecciona el archivo que acabas de guardar.</li><li>Ya puedes leer sin conexión. El progreso se guarda en la app por separado.</li></ol>${toolLinks[1] ? `<a class="pill" href="${esc(toolLinks[1])}" target="_blank" rel="noopener noreferrer">Visitar Lee.pe ↗</a>` : ""}`,
  );
}
const buy = (w) =>
  w.cents
    ? `<button class="btn" data-purchase data-action="ad38e52936c64" data-click-args="${esc(JSON.stringify([w.id]))}">${inPresale(w) ? "Reservar en preventa" : "Comprar por WhatsApp"} · ${money(w)}</button>`
    : `<a class="btn" href="/api/pdf/${w.id}" download>↓ Descargar PDF gratis</a><a class="pill" href="/api/epub/${w.id}" download>↓ EPUB gratis</a><button class="pill" data-action="aa1eba9f1d0ca" data-click-args="${esc(JSON.stringify([w.id]))}">Leer en Lee.pe</button>`;
async function purchase(btn, id) {
  btn.disabled = true;
  try {
    location.assign((await api("buy/" + id, { campaign: campaignId() })).url);
  } finally {
    btn.disabled = false;
  }
}
function author(a) {
  return `<div class="row">${a.photo ? '<img class="portrait" width="82" height="82" src="' + esc(a.photo) + '" alt="Retrato de ' + esc(a.name) + '">' : ""}<a class="author" href="/autor/${a.id}">${esc(a.name)} ↗</a></div>`;
}
function detail(w) {
  const i = works.indexOf(w);
  return `<section class="section split"><div>${stage(i)}${gallery(w)}</div><div><div class="label">${esc(w.genre)} · ${w.cents ? "PDF + EPUB" : "PDF"}</div><h1>${titles[i]}</h1>${author(w.author)}<p>${esc(w.summary)}</p>${countdown(w)}<div class="row"><a class="pill" href="#leer">${w.cents ? "Leer muestra" : "Leer completo"}</a>${buy(w)}</div>${share(w)}${shelving(w)}${episodeNav(w)}<br><button data-action="a69d2f04d40db" data-click-args="${esc(JSON.stringify([w.id]))}">${item("fav", w.id) ? "♥ Guardado" : "♡ Guardar"}</button></div></section><section class="wrap split"><div><h2>Sobre el autor</h2><p>${esc(w.author.bio)}</p></div>${rating(w)}</section>`;
}
const myVotes = new Map();
function rating(w) {
  return `<div><p>Editorial ★ ${w.score ?? "Sin valorar"} · Lectores ★ ${w.average?.toFixed(1) ?? "—"} (${w.count})</p><p id="ratingScale-${esc(w.id)}">Escala de 1 a 5 estrellas. 1 es la valoración mínima y 5 la máxima.</p><div class="stars" role="group" aria-label="Tu valoración" aria-describedby="ratingScale-${esc(w.id)}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" aria-label="${n} ${n === 1 ? "estrella" : "estrellas"}" aria-pressed="${myVotes.get(w.id) === n}" data-action="a799c318bda95" data-click-args="${esc(JSON.stringify([w.id, n]))}">☆</button>`).join("")}</div></div>`;
}
function favorite(id) {
  return changeItem("fav", id, !item("fav", id));
}
async function vote(id, stars) {
  await api("vote/" + id, { stars });
  myVotes.set(id, stars);
  await load();
  await render();
  popup("Tu valoración se guardó.");
}
let stream = "Recientes",
  topic = "",
  query = "",
  pageLimit = 10;
const dateLabel = (w) =>
  w.created
    ? new Date(w.created).toLocaleDateString("es-PE", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "";
const followed = (id) => item("follow", id);
const bookmark = (w) =>
  `<button class="mark" aria-pressed="${!!item("fav", w.id)}" aria-label="Guardar lectura" data-action="a69d2f04d40db" data-click-args="${esc(JSON.stringify([w.id]))}">${item("fav", w.id) ? "◆ Guardado" : "◇ Guardar"}</button>`;
function followButton(id) {
  const active = !!followed(id);
  return `<button class="follow" aria-pressed="${active}" data-action="af2186fc6a955" data-click-args="${esc(JSON.stringify([id]))}">${active ? "Siguiendo ✓" : "+ Seguir"}</button>`;
}
function follow(id) {
  return changeItem("follow", id, !followed(id));
}
function avatar(a) {
  return a.photo
    ? `<img alt="${esc("Retrato de " + a.name)}" class="face" width="34" height="34" src="${esc(jacketSource(a.photo))}">`
    : `<span class="face">${esc(a.name[0])}</span>`;
}
function byline(w) {
  return `<a class="byline" href="/autor/${w.authorId}">${avatar(w.author)} ${esc(w.author.name)}</a>`;
}
const short = (w) => `${w.minutes || 1} min de lectura · ${dateLabel(w)}`;
function storyCard(w) {
  return `<article class="entry"><div class="row entryAuthor">${byline(w)} <small>${esc(w.genre)}</small></div><a href="${url(w)}" class="entryLink"><div><h2>${esc(w.title)}</h2><p>${esc(w.summary)}</p></div><img loading="lazy" alt="" src="${esc(jacketSource(w.cover))}"></a><div class="row between entryMeta"><small>${short(w)}　 ♡ ${w._count?.reactions || 0}　 ◯ ${w._count?.responses || 0}</small>${bookmark(w)}</div></article>`;
}
function feedRows(ids) {
  return ids.map((id) => works.find((w) => w.id === id)).filter(Boolean);
}
function entries() {
  if (blogIndex && stream === "Recientes" && !topic && !query)
    return (
      feedRows(blogIndex.ids).map(storyCard).join("") +
      pageLinks(requestedPage(), blogIndex.total)
    );
  if (blogIndex && !filteredPosts) return "";

  let rows = mag().filter(
    (w) =>
      (!topic || w.genre === topic) &&
      [w.title, w.summary, w.author.name, w.kind, w.genre]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (stream !== "Siguiendo" || followed(w.authorId)) &&
      (stream !== "Guardados" || item("fav", w.id)),
  );
  if (blogIndex) rows = filteredPosts.rows;
  else if (stream === "Para ti") rows = rank(rows);
  else if (stream === "Populares")
    rows.sort(
      (a, b) => (b._count?.reactions || 0) - (a._count?.reactions || 0),
    );
  else
    rows.sort(
      (a, b) =>
        new Date(b.created) - new Date(a.created) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  if (stream === "Recientes" && !topic && !query && !location.hash) {
    const page = requestedPage();
    return (
      rows
        .slice((page - 1) * 12, page * 12)
        .map(storyCard)
        .join("") + pageLinks(page, rows.length)
    );
  }
  return rows.length
    ? rows.slice(0, pageLimit).map(storyCard).join("") +
        ((blogIndex ? filteredPosts.total : rows.length) > pageLimit
          ? '<button class="pill" data-action="abb51ef44cb88">Mostrar más</button>'
          : "")
    : "<p>" +
        (stream === "Siguiendo"
          ? "Sigue a un autor para ver sus textos aquí."
          : "No hay lecturas en esta selección.") +
        "</p>";
}
function resetPage() {
  const u = new URL(location.href);
  if (!u.searchParams.has("pagina")) return;
  u.searchParams.delete("pagina");
  history.replaceState(null, "", u);
}
function blogSignals(kind, value) {
  const ids = user
    ? shelf.items
        .filter((x) => x.kind === kind && (!value || x.value === value))
        .map((x) => x.target)
    : Object.keys(localStorage)
        .filter(
          (k) =>
            k.startsWith(kind) && (!value || localStorage.getItem(k) === value),
        )
        .map((k) => k.slice(kind.length));
  return [...new Set(ids)].slice(-2000);
}
async function updateBlog(more = false) {
  clearTimeout(blogTimer);
  blogRequest?.abort();
  const node = $("#entries");
  if (!node || !blogIndex) return;
  const request = (blogRequest = new AbortController());
  const prev = more && filteredPosts ? filteredPosts.rows : [];
  const body = {
    stream,
    q: query,
    topic,
    page: 1 + Math.floor(prev.length / 10),
  };
  if (stream === "Siguiendo" || stream === "Para ti")
    body.follow = blogSignals("follow");
  if (stream === "Guardados") body.fav = blogSignals("fav");
  if (stream === "Para ti") {
    body.pending = blogSignals("status", "Quiero leer");
    body.topics = blogSignals("topic");
    body.read = [
      ...new Set([
        ...blogSignals("fav"),
        ...blogSignals("notes"),
        ...blogSignals("progress"),
        ...blogSignals("status", "Terminado"),
      ]),
    ].slice(-2000);
  }
  try {
    const data = await api("blog-filter", body, request.signal);
    if (!node.isConnected || request.signal.aborted) return;
    filteredPosts = { rows: prev.concat(data.works), total: data.feed.total };
    pageLimit = body.page * 10;
    node.innerHTML = entries();
  } catch (err) {
    if (!request.signal.aborted) notify(err);
  }
}
function refreshEntries(more = false) {
  resetPage();
  if ($(".leadStory")) $(".leadStory").hidden = !!(topic || query);
  if (blogIndex) {
    clearTimeout(blogTimer);
    blogRequest?.abort();
    if (stream !== "Recientes" || topic || query) {
      if (more) return updateBlog(true);
      blogTimer = setTimeout(() => updateBlog(), 200);
      return;
    }
    if (scopedCatalog !== scopeForRoute()) return render();
  }
  $("#entries").innerHTML = entries();
}
function changeStream(name) {
  resetPage();
  stream = name;
  pageLimit = 10;
  render();
}
function magazine() {
  const topics = blogIndex?.genres ?? [...new Set(mag().map((w) => w.genre))],
    writers = blogIndex
      ? feedRows(blogIndex.voices)
      : [...new Map(mag().map((w) => [w.authorId, w])).values()];
  return `<div class="magazine v2">${sectionSwitch("revista")}<div class="row between"><div><div class="label">No Para Todos · Lecturas libres</div><h1>Blog <i>abierto</i></h1></div><a class="btn" href="${user && user.role !== "READER" ? "#columna" : "#publicar"}">✎ Escribir</a></div>${folioLinks()}${leadStory()}<div class="columns"><div><div class="tabs">${["Recientes", "Para ti", "Siguiendo", "Populares", "Guardados"].map((x) => `<button class="${stream === x ? "current" : ""}" data-action="ad9b0af7d55f4" data-click-args="${esc(JSON.stringify([x]))}">${x}</button>`).join("")}</div><div class="row searchrow"><input type="search" aria-label="Buscar en el blog" maxlength="200" placeholder="Buscar en el blog" value="${esc(query)}" data-input-action="abfe139eaee1a"><select aria-label="Tema" data-change-action="a35d607747117"><option value="">Todos los temas</option>${topics.map((x) => `<option ${topic === x ? "selected" : ""}>${esc(x)}</option>`).join("")}</select></div><div id="entries">${entries()}</div></div><aside><h3>Selección editorial</h3>${(blogIndex
    ? feedRows(blogIndex.picks)
    : mag()
  )
    .slice()
    .sort(
      (a, b) =>
        Number(b.featured) - Number(a.featured) ||
        (b.score || 0) - (a.score || 0),
    )
    .slice(0, 3)
    .map(
      (w, j) =>
        `<a class="pick" href="${url(w)}"><i>0${j + 1}</i><strong>${esc(w.title)}<small>${esc(w.author.name)}</small></strong></a>`,
    )
    .join("")}<h3>Voces para seguir</h3><div class="voiceList">${writers
    .slice(0, 6)
    .map(
      (w) =>
        `<div class="voiceRow">${byline(w)}${followButton(w.authorId)}</div>`,
    )
    .join(
      "",
    )} </div><a class="communityLink" href="#lectores">Comunidad lectora →</a><small class="syncNote">${user ? "Biblioteca sincronizada con tu cuenta." : "Seguimientos y guardados en este dispositivo."}</small></aside></div>${seriesGrid()}</div>`;
}
function formatText(text) {
  return esc(text)
    .replace(/^## (.+)$/gm, '<strong class="subhead">$1</strong>')
    .replace(/^&gt; (.+)$/gm, '<em class="quote">$1</em>')
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
}
function coverFigure(w) {
  return `<figure class="coverFigure"><img class="leadPhoto" src="${esc(w.cover)}" alt="${esc(w.coverAlt || "Portada de " + w.title)}"><figcaption>${esc(w.coverCaption)}<small>${esc(w.coverCredit)}</small></figcaption></figure>`;
}
function gallery(w) {
  return w.gallery?.length
    ? `<div class="row photos">${w.gallery.map((src, i) => `<button data-action="a5ebaa132d88a"><img loading="lazy" src="${esc(src)}" alt="${esc("Imagen " + (i + 1) + " de " + (w.title || "la obra"))}"></button>`).join("")}</div>`
    : "";
}
function zoom(btn) {
  popup('<img style="width:100%" src="' + btn.querySelector("img").src + '">');
}
function highlight(id) {
  const sel = window.getSelection();
  if (
    !sel.rangeCount ||
    !$(".prose").contains(sel.anchorNode) ||
    !$(".prose").contains(sel.focusNode) ||
    !sel.toString().trim()
  )
    return popup("Selecciona una frase del texto primero.");
  const text = sel.toString().trim();
  if (text.length > 400) return popup("Selecciona hasta 400 caracteres.");
  return changeItem("notes", id, true, text);
}
function notes(id) {
  let list = JSON.parse(item("notes", id) || "[]");
  return list.length
    ? "<details><summary>Mis citas · " +
        list.length +
        "</summary>" +
        list.map((t) => "<blockquote>" + esc(t) + "</blockquote>").join("") +
        `<button data-action="a46da1ea623a4" data-click-args="${esc(JSON.stringify([id]))}">Borrar mis citas</button></details>`
    : "";
}
async function clap(btn, id, on) {
  btn.disabled = true;
  try {
    const result = await api("applause/" + id, { on });
    btn.textContent = (on ? "♥ " : "♡ ") + result.total + " aplausos";
    bindUIEvent(btn, "click", () => clap(btn, id, !on));
    const w = works.find((w) => w.id === id);
    if (w._count) w._count.reactions = result.total;
  } finally {
    btn.disabled = false;
  }
}
function community(w, d) {
  return `<div class="row interactions discussionTools"><button data-action="a32a293f0c9f1" data-click-args="${esc(JSON.stringify([w.id, !d.applauded]))}">${d.applauded ? "♥" : "♡"} ${w._count?.reactions || 0} aplausos</button>${bookmark(w)}<button data-action="aaf4c1f817002" data-click-args="${esc(JSON.stringify([w.id]))}">Guardar cita</button><button data-action="aee3197679258">Respuestas (${w._count?.responses || 0})</button></div>`;
}
async function read(w) {
  const d = await api("read/" + w.id),
    parts = d.content.split("\n---\n");
  w.linkedBooks = d.linkedBooks;
  if (location.hash === "#continuar" && item("progress", w.id))
    step = Math.min(
      parts.length - 1,
      Number(item("progress", w.id).split(":")[0]),
    );
  step = Math.min(parts.length - 1, step);
  const day = new Date(Date.now() - 18000000).toISOString().slice(0, 10);
  const key = "visit" + w.id + ":" + day;
  if (!sessionStorage.getItem(key)) {
    sessionStorage.setItem(key, "1");
    api("visit/" + w.id, {}).catch(() => sessionStorage.removeItem(key));
  }
  const related = relatedWorks(w);
  return `<section class="${theme}"><progress aria-label="Progreso del texto visible" id="readingProgress" max="100" value="0"></progress><article class="read essay"><div class="row between readerTools"><a href="${w.kind === "Libro" ? url(w) : "/blog"}">← Volver</a>${readingControls(w)}</div><span class="label readerGenre">${esc([...new Set([w.kind, w.genre].filter(Boolean))].join(" · "))}</span><h1>${esc(w.title)}</h1><p class="dek">${esc(w.summary)}</p><div class="row readerSignature">${byline(w)}${followButton(w.authorId)}<small>${short(w)}</small></div>${countdown(w)}${community(w, d)}${episodeNav(w)}${w.kind === "Libro" ? "" : coverFigure(w)}<p class="readingMode">${w.cents && !d.content ? "Muestra pendiente de confirmación editorial" : w.cents ? "Muestra · Fragmento " + (step + 1) + " de " + parts.length : "Lectura íntegra"}</p>${readingBar()}<div data-parts="${w.cents ? parts.length : 1}" class="prose ${d.articleHtml ? "articleBody" : ""}" style="font:${size}px/1.75 Georgia">${d.articleHtml || formatText(w.cents ? parts[step] : parts.join("\n\n"))}</div><button id="markSelection" class="btn" data-id="${w.id}" hidden>Subrayar y anotar</button><div id="annotations" data-id="${w.id}"></div>${gallery(w)}<div class="row interactions">${w.cents && step ? '<button data-action="a63cce69ebac0">← Anterior</button>' : ""}${w.cents && step + 1 < parts.length ? '<button class="pill" data-action="a7a23b000fef0">Siguiente fragmento →</button>' : ""}${buy(w)}<button data-action="aaf4c1f817002" data-click-args="${esc(JSON.stringify([w.id]))}">Guardar cita</button></div>${notes(w.id)}${episodeNav(w)}${shelving(w)}${share(w)}${rating(w)}<div class="item">${author(w.author)}<p>${esc(w.author.bio)}</p></div>${thread(w, d)}${related.length ? "<h3>Para seguir leyendo</h3>" + related.map(storyCard).join("") : ""}</article></section>`;
}
window.addEventListener("scroll", updatePercent, { passive: true });
window.addEventListener("resize", updatePercent, { passive: true });
function input(k, label, v = "", type = "text") {
  return `<label>${label}<input name="${k}" type="${type}" value="${esc(v)}" required></label>`;
}
const imageField =
  '<label>Imagen pública · JPG, PNG o WebP hasta 5 MB<input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label>';
function studio() {
  return `<details class="import"><summary>Importar PDF o EPUB</summary><p>El archivo se procesa en este dispositivo. En libros de pago se propone una muestra de hasta el 15 % con fragmentos de los capítulos detectados. El reconocimiento depende del formato. Revisa el resultado antes de enviarlo.</p><input type="file" accept=".epub,.pdf" data-change-action="a6648d6976baf"><output id="importMsg"></output></details>
 <details><summary>Galería y contraportada</summary><p>Hasta 4 imágenes públicas. La primera será la contraportada. Una selección nueva reemplaza la galería previa.</p><input type="file" multiple name="gallery" accept="image/png,image/jpeg,image/webp"><label>Retirar galería<input type="checkbox" name="clearGallery"></label></details>
 <div class="row toolbar"><button type="button" data-action="a5997d8eb98a3">Título</button><button type="button" data-action="acad482ca281e"><b>Negrita</b></button><button type="button" data-action="aff126d5b12c0"><i>Cursiva</i></button><button type="button" data-action="aa1422dfdda79">❝ Cita</button><button type="button" data-action="a2a0bf946002c">Vista previa ↗</button></div>`;
}
function formatSelection(prefix, suffix) {
  const area = $("[name=content]"),
    start = area.selectionStart,
    end = area.selectionEnd;
  area.setRangeText(
    prefix + (area.value.slice(start, end) || "Texto") + suffix,
    start,
    end,
    "select",
  );
  area.focus();
  area.dispatchEvent(new Event("input", { bubbles: true }));
}
function previewDraft() {
  popup(
    '<div class="prose" style="white-space:pre-wrap;overflow-wrap:anywhere"><h2>' +
      esc($("[name=title]").value) +
      "</h2>" +
      formatText($("[name=content]").value) +
      "</div>",
  );
}
async function importBook(el) {
  const file = el.files[0],
    form = el.form,
    area = form.elements.content,
    msg = $("#importMsg");
  if (!file) return;
  if (file.size > 20000000) {
    msg.textContent = "Máximo 20 MB.";
    return;
  }
  if (area.value && !confirm("¿Reemplazar el texto actual por el importado?"))
    return;
  const paid = Number(form.elements.price.value) > 0;
  if (
    !paid &&
    !confirm(
      "Precio cero. Se importará el contenido completo para publicarlo gratis. ¿Continuar?",
    )
  )
    return;
  const original = area.value;
  msg.textContent = "Procesando en el navegador…";
  try {
    const lib = await import("/import.mjs");
    const pages = await lib[/\.pdf$/i.test(file.name) ? "pdf" : "epub"](
      new Uint8Array(await file.arrayBuffer()),
    );
    const text = paid ? lib.sample(pages) : pages.join("\n\n");
    if (!text.trim())
      throw Error("No se detectó texto. Los escaneos necesitan OCR.");
    if (text.length > 80000)
      throw Error(
        "Supera los 80 000 caracteres. Selecciona el texto manualmente.",
      );
    if (area.value !== original || !form.isConnected)
      throw Error("El borrador cambió durante la importación.");
    area.value = text;
    form.dataset.imported = paid ? "sample" : "full";
    area.dispatchEvent(new Event("input", { bubbles: true }));
    msg.textContent =
      (paid ? "Muestra" : "Texto completo") +
      " · " +
      text.length +
      " caracteres. Revisa el texto y sus cortes.";
  } catch (error) {
    msg.textContent = "No se importó el archivo. " + error.message;
  } finally {
    el.value = "";
  }
}
function copyButton(getText) {
  const download = document.createElement("button");
  download.type = "button";
  download.textContent = "Descargar mi copia";
  bindUIEvent(download, "click", () => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([getText()], { type: "application/json" }),
    );
    link.download = "borrador.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });
  return download;
}
function protectDraft(f, status) {
  let timer,
    inFlight,
    blocked = false,
    dirty = false,
    manual = false;
  const id = f.elements.id,
    stamp = f.elements.updated,
    owner = user.id;
  const startingHash = location.hash;
  const newKey = "draft" + crypto.randomUUID().replaceAll("-", "");
  const snapshot = () => {
    const draft = { imported: f.dataset.imported };
    for (const field of [
      "updated",
      "seriesId",
      "season",
      "episode",
      "title",
      "genre",
      "kind",
      "summary",
      "price",
      "content",
      "sampleText",
      "coverAlt",
      "coverCaption",
      "coverCredit",
      "articleHtml",
      "signature",
      "penName",
    ]) {
      if (f.elements[field]) draft[field] = f.elements[field].value;
    }
    sessionStorage.setItem(f.dataset.key, JSON.stringify(draft));
  };
  function schedule() {
    clearTimeout(timer);
    if (!manual && !blocked && dirty) timer = setTimeout(save, 2500);
  }
  function save() {
    if (!dirty || inFlight || blocked || manual) return inFlight;
    const data = new FormData(f);
    if (
      !id.value &&
      !["title", "content", "summary", "articleHtml"].some((k) =>
        String(data.get(k) || "").trim(),
      )
    )
      return;
    if (Number(data.get("price")) > 0 && f.dataset.imported === "full") {
      status.textContent = "Importa una muestra para vender este libro.";
      return;
    }
    data.delete("clearGallery");
    data.set("action", "auto");
    if (!id.value) data.set("newKey", newKey);
    const cover = f.elements.image.files[0];
    data.delete("gallery");
    dirty = false;
    status.textContent = "Guardando borrador…";
    inFlight = api("works", data)
      .then((result) => {
        id.value = result.id;
        stamp.value = result.updated;
        if (cover && cover === f.elements.image.files[0]) {
          f.elements.image.value = "";
          const preview = f.querySelector(".coverPreview");
          if (preview) preview.dataset.original = result.cover;
        }
        const old = f.dataset.key;
        f.dataset.key = "draft:" + owner + ":" + id.value;
        snapshot();
        if (old !== f.dataset.key) sessionStorage.removeItem(old);
        if (
          f.isConnected &&
          location.hash === startingHash &&
          ["#columna", "#editar"].includes(location.hash)
        )
          history.replaceState(null, "", "#editar/" + id.value);
        status.textContent = dirty
          ? "Cambios pendientes…"
          : "Guardado en el servidor · " +
            new Date().toLocaleTimeString("es-PE") +
            (f.elements.gallery?.files.length ||
            f.elements.clearGallery?.checked
              ? " · Guarda la galería manualmente"
              : "");
      })
      .catch((err) => {
        dirty = true;
        if (err.status === 409) {
          blocked = true;
          status.textContent =
            "Hay una versión más reciente. Se detuvo el guardado. ";
          status.append(
            copyButton(() => sessionStorage.getItem(f.dataset.key)),
          );
        } else {
          status.textContent =
            "No se guardó en el servidor. " +
            err.message +
            " · Se conserva la copia local.";
          clearTimeout(timer);
        }
      })
      .finally(() => {
        inFlight = null;
        if (
          dirty &&
          !blocked &&
          !manual &&
          status.textContent.startsWith("Cambios pendientes")
        )
          schedule();
      });
    return inFlight;
  }
  bindUIEvent(f, "input", (e) => {
    if (e.target.closest(".writingDesk")) return;
    if (
      e.target.type === "file" &&
      e.target.name !== "image" &&
      e.target.name !== "gallery"
    )
      return;
    snapshot();
    dirty = true;
    if (blocked) return;
    status.textContent = "Cambios pendientes…";
    schedule();
  });
  f.synced = () => !blocked && !dirty && !inFlight;
  f.flush = () => {
    clearTimeout(timer);
    return save();
  };
  f.beforeSubmit = async () => {
    manual = true;
    clearTimeout(timer);
    await inFlight;
    if (blocked) return false;
    return true;
  };
  f.resume = () => {
    manual = false;
    if (dirty && !blocked) schedule();
  };
  f.newKey = newKey;
  f.guard = (event) => {
    if (dirty || inFlight) {
      event.preventDefault();
      event.returnValue = "";
    }
  };
  window.addEventListener("beforeunload", f.guard);
  document.addEventListener("visibilitychange", f.flush);
  f.detach = () => {
    window.removeEventListener("beforeunload", f.guard);
    document.removeEventListener("visibilitychange", f.flush);
    f.flush();
  };
}

function activateEditor() {
  const f = $('form[data-path="works"]');
  if (!f) return;
  const isColumn = f.classList.contains("columnStudio");
  if (isColumn)
    import("/composer.js").then((m) => {
      if (f.isConnected) m.mount(f, { api, esc, popup, formatText, works });
    });
  const key =
    "draft:" +
    user.id +
    ":" +
    (f.elements.id.value || (isColumn ? "column" : "new"));
  f.dataset.key = key;
  const status = document.createElement("small");
  status.className = "draftState";
  status.setAttribute("role", "status");
  f.prepend(status);
  const cached = sessionStorage.getItem(key);
  if (cached) {
    const data = JSON.parse(cached);
    const restore = document.createElement("button");
    restore.type = "button";
    restore.textContent = "Recuperar copia de esta pestaña";
    bindUIEvent(restore, "click", () => {
      for (let k of ["title", "content", "summary", "price", "genre", "kind"])
        f.elements[k].value = data[k];
      if (f.elements.sampleText)
        f.elements.sampleText.value = data.sampleText || "";
      for (const k of ["seriesId", "season", "episode"])
        if (data[k]) f.elements[k].value = data[k];
      f.dataset.imported = data.imported || "";
      if (isColumn) {
        for (const key of [
          "articleHtml",
          "coverAlt",
          "coverCaption",
          "coverCredit",
          "signature",
          "penName",
        ])
          f.elements[key].value =
            data[key] || (key === "signature" ? "name" : "");
        f.restoreColumn?.();
      }
      restore.remove();
      f.elements.title.dispatchEvent(new Event("input", { bubbles: true }));
    });
    if (data.updated === f.elements.updated.value) status.append(restore);
    else {
      status.textContent =
        "Existe una copia anterior. Se conserva la versión del servidor. ";
      status.append(copyButton(() => cached));
    }
  }
  protectDraft(f, status);
}
function insights(root, blog) {
  const {
    stats = [],
    sales,
    comments = [],
    pending = [],
    writers = [],
    works: items,
  } = panelData;
  const titleById = new Map([...works, ...items].map((x) => [x.id, x.title]));
  const sum = (k) => stats.reduce((n, x) => n + x._sum[k], 0);
  const amount = (n) => "S/ " + ((n || 0) / 100).toFixed(2);
  return `<details id="audience" class="dashboard" open><summary>${blog ? "Audiencia del blog" : "Audiencia y ventas"}</summary><div class="stats"><div>Lecturas<b>${sum("reads")}</b></div><div>Descargas<b>${sum("downloads")}</b></div>${blog ? "" : `<div>Ventas cobradas<b>${amount(sales?._sum.cents)}</b></div><div>Liquidado<b>${amount(sales?._sum.royalty)}</b></div>`}</div>${stats.map((x) => `<div class="row item"><strong>${esc(titleById.get(x.workId) || "Obra retirada")}</strong>${x._sum.reads} lecturas · ${x._sum.downloads} descargas</div>`).join("")}</details>
 <section class="activityBox"><div class="row between"><h2>Actividad diaria</h2><select aria-label="Periodo de actividad" data-change-action="activityRange"><option value="30">Últimos 30 días</option><option value="7">Últimos 7 días</option></select></div><div id="activityData">${activityChart(panelData.month || [])}</div></section>
 ${blog ? "" : `<details><summary>Liquidaciones pendientes (hasta 100) · ${pending.length}</summary><p>Registra el monto efectivamente pagado al autor según su acuerdo. El registro no transfiere dinero.</p>${pending.map((o) => `<div class="row item"><strong>${esc(o.work.title)} · ${esc(o.work.author.name)}<br>${o.id}</strong>${money(o)} ${root ? `<button class="pill" data-action="a07082cceba12" data-click-args="${esc(JSON.stringify([o.id]))}">Registrar liquidación</button>` : ""}</div>`).join("")}</details>`}
 ${
   root
     ? `<details id="reviewComments"><summary>Respuestas por revisar · ${comments.filter((c) => !c.approved).length}</summary>${comments.map((c) => `<section class="item"><strong>${esc(c.work.title)} · ${esc(c.name)}</strong>${c.review ? " · Reseña" : c.parentId ? " · Réplica" : ""}${c.spoiler ? " · Spoiler" : ""}<p>${esc(c.body)}</p>${c.approved ? "Visible" : `<button class="pill" data-action="a1ab45eb7e8de" data-click-args="${esc(JSON.stringify([c.id]))}">Aprobar</button>`} <button data-action="a1edc313dc246" data-click-args="${esc(JSON.stringify([c.id]))}">Eliminar</button></section>`).join("")}</details>
 <details><summary>Acceso de escritores · ${writers.length}</summary>${writers.map((u) => `<div class="row item"><strong>${esc(u.name)} · ${esc(u.email)}</strong><button class="pill" data-action="a4b8e6c715a0f" data-click-args="${esc(JSON.stringify([u.id]))}">Restablecer clave</button></div>`).join("")}</details>`
     : ""
 }`;
}
async function moderate(id, action) {
  if (
    action === "remove" &&
    !confirm("¿Eliminar definitivamente la respuesta?")
  )
    return;
  await api("moderate/" + id, { action });
  render();
}
async function resetWriter(id) {
  if (
    !confirm(
      "¿Reemplazar la contraseña del escritor y cerrar todas sus sesiones?",
    )
  )
    return;
  const { temporary } = await api("reset/" + id, {});
  popup(
    "Entrega esta clave por un canal privado y pide al escritor que la cambie al ingresar.<code>" +
      esc(temporary) +
      "</code>",
  );
}
function settle(id) {
  ledgerQuery = { filter: "Pendiente", q: id, page: 1, month: "" };
  go("ventas");
}
function column(w = {}) {
  const meta = (key, label, max) =>
    `<label>${label}<input name="${key}" maxlength="${max}" value="${esc(w[key])}"></label>`;
  return `<h1 class="srOnly">Editor de publicaciones</h1><form aria-label="Editar publicación" class="columnStudio" data-author="${esc(user.name)}" data-path="works"><input type="hidden" name="id" value="${w.id || ""}"><input type="hidden" name="updated" value="${w.updated || ""}"><input type="hidden" name="price" value="0"><textarea hidden name="content">${esc(w.content)}</textarea><textarea hidden name="articleHtml">${esc(w.articleHtml)}</textarea>
 <div class="row between desk"><a href="#panel-blog">← Panel</a><span class="wordcount"></span><button type="button" class="previewColumn">Vista previa ↗</button><button type="submit" value="draft" disabled class="pill">Guardar borrador</button><button type="submit" value="publish" disabled class="btn">Publicar</button></div>
 ${drafts(w)}<div class="row"><select name="kind" aria-label="Formato">${["Opinión", "Panfleto", "Ensayo", "Relato", "Poema", "Capítulo"].map((k) => "<option " + (w.kind === k ? "selected" : "") + ">" + k + "</option>").join("")}</select><input name="genre" placeholder="Tema de la publicación" aria-label="Tema" required maxlength="120" value="${esc(w.genre)}"></div>
 <fieldset class="signatureChoice" ${w.kind === "Panfleto" ? "" : "hidden"}><legend>Firma pública del panfleto</legend><label>Firmar con<select name="signature"><option value="name">Mi nombre</option><option value="pen" ${w.penName ? "selected" : ""}>Seudónimo</option></select></label><label>Seudónimo<input name="penName" maxlength="60" value="${esc(w.penName)}"></label><small>Con seudónimo, el perfil público de esta firma no mostrará tu nombre, foto ni enlaces personales.</small></fieldset>
 <input name="title" class="headline" required maxlength="120" placeholder="Título" aria-label="Título" value="${esc(w.title)}">
 <textarea name="summary" class="subtitle" placeholder="Subtítulo o bajada…" aria-label="Subtítulo" required maxlength="1500">${esc(w.summary)}</textarea>
 <label class="coverDrop"><img class="coverPreview" data-original="${esc(w.cover)}" ${w.cover ? 'src="' + esc(w.cover) + '"' : "hidden"} alt="Portada"><span>＋ Añadir o cambiar portada</span><input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label>
 <div class="creditGrid">${meta("coverCaption", "Pie de portada", 300)}${meta("coverCredit", "Crédito de portada", 180)}${meta("coverAlt", "Descripción accesible", 300)}</div>
 <div class="formatbar" role="group" aria-label="Formato del texto"></div><div class="floating" role="group" aria-label="Formato de la selección" hidden></div><div class="paper articleBody"></div>
 <small>Enter crea un párrafo; Mayúsculas + Enter inserta un salto de línea. Usa + Bloque o escribe / en una línea vacía para insertar multimedia. Selecciona texto para darle formato. Pulsa una imagen para editarla. Puedes pegar imágenes desde el portapapeles.</small></form>`;
}
function editor(w = {}) {
  if (w.kind && w.kind !== "Libro") return column(w);
  return `<a href="#panel">← Mi panel</a><h1>Editar publicación</h1><form class="studio" data-path="works"><input type="hidden" name="id" value="${w.id || ""}"><input type="hidden" name="updated" value="${w.updated || ""}">${drafts(w)}${input("title", "Título", w.title)}<label>Formato<select name="kind">${["Libro"].map((x) => "<option " + (w.kind === x ? "selected" : "") + ">" + x + "</option>").join("")}</select></label>${input("genre", "Género o tema", w.genre)}${input("price", "Precio en soles · 0 para acceso libre. Solo se venden libros.", (w.cents || 0) / 100)}${imageField}<label>Sinopsis<textarea name="summary" required maxlength="1500">${esc(w.summary)}</textarea></label>${studio()}<label>Texto completo o material de trabajo. Solo se publica íntegro si el precio es cero.<textarea name="content" required maxlength="80000">${esc(w.content)}</textarea></label><label>Muestra pública del libro de pago · máximo 1.500 palabras. Confirma aquí los fragmentos autorizados y sepáralos con --- .<textarea name="sampleText" maxlength="80000">${esc(w.sampleText)}</textarea></label><button class="pill" value="draft">Guardar borrador</button><button class="btn" value="review">Enviar a revisión</button></form>`;
}
function firstPublication(items, blog) {
  const draft = items.find((w) => w.state === "DRAFT");
  const published = items.some((w) => w.state === "PUBLISHED");
  const pending = items.some((w) => w.state === "REVIEW");
  if (published) return "";
  const next = draft
    ? "#editar/" + encodeURIComponent(draft.id)
    : blog
      ? "#columna"
      : "#editar";
  return `<details class="workbox firstPublication" ${!items.length ? "open" : ""}><summary>Tu primera publicación · ${blog ? "Blog" : "Libro"}</summary>
 <ol><li>${draft ? "Continúa con «" + esc(draft.title || "Sin título") + "»." : "Empieza un borrador o importa tu texto."}</li>
 <li>Añade título, tema, resumen y portada. Revisa los créditos de las imágenes.</li>
 <li>${blog ? "Comprueba la vista previa y pulsa Publicar cuando esté listo." : pending ? "Tu libro está en revisión. Consulta el estado en Obras." : "Si el libro es de pago, revisa la muestra antes de enviarlo a revisión editorial."}</li></ol>
 <div class="row"><a class="pill" href="${next}">${draft ? "Continuar borrador" : blog ? "Escribir en el blog" : "Crear libro"}</a>${blog ? '<a href="#importar-medium">Traer artículos de Medium</a>' : '<a href="#panel-blog">Prefiero publicar un artículo</a>'}</div></details>`;
}
async function panel(area = "editorial") {
  panelData = await api("panel?area=" + area);
  const root = user.role === "SUPERADMIN",
    { orders } = panelData;
  const blog = area === "blog";
  const items = panelData.works.filter((w) =>
    blog ? w.kind !== "Libro" : w.kind === "Libro",
  );
  return `<div class="deskLayout">${deskNavigation()}<div id="overview"><div class="row between"><span class="label">${root ? "Superadmin" : "Escritor"}</span><button data-action="ab079fbffe9c9">Cerrar sesión</button></div><h1 class="deskTitle">${blog ? "Mi blog" : "Mi editorial"} <span>${esc(user.name)}</span></h1><nav class="workspaceTabs" aria-label="Área de trabajo"><a class="pill" ${blog ? "" : 'aria-current="page"'} href="#panel">Editorial · libros</a> <a class="pill" ${blog ? 'aria-current="page"' : ""} href="#panel-blog">Blog · panfletos y columnas</a></nav>${root ? "" : firstPublication(items, blog)}${blog ? "" : root ? deskTasks(await api("control")) : '<a class="pill" href="#ventas">Mis ventas y regalías</a>'}<div class="row">${blog ? '<a href="#columna" class="btn">+ Escribir columna o panfleto</a><a href="#importar-medium" class="pill">Importar publicaciones</a>' : '<a href="#editar" class="pill">+ Libro</a><button class="btn" data-action="a9f4c0392695a">+ Original privado</button>'}<a class="pill" href="#exportar">Exportar publicaciones</a><button data-action="ad303ee0cc076">Mi perfil</button><button data-action="ad9c4f4ef340b">Cambiar contraseña</button>${root ? '<button class="pill" data-action="a86849427b1fd">Crear escritor</button>' : ""}</div><div class="stats"><div>Publicaciones<b>${items.length}</b></div><div>En revisión<b>${items.filter((w) => w.state === "REVIEW").length}</b></div>${blog ? "" : `<div>Pedidos recientes<b>${orders.length}</b></div>`}</div>${root && !blog ? staffPanel() : ""}${insights(root, blog)}${blog ? sagaPanel() : ""}<h2 id="myWorks">Obras</h2><div class="row workFilters"><input placeholder="Buscar por título o autor" id="workQuery" aria-label="Buscar obras del panel por título o autor" data-input-action="aeac2c43379f6"><select id="workFilter" aria-label="Estado" data-change-action="a8b9d0e58fed6"><option value="">Todos los estados</option><option value="REVIEW">En revisión</option><option value="DRAFT">Borradores</option><option value="PUBLISHED">Publicados</option><option value="HIDDEN">Ocultos</option></select><select id="workOrder" aria-label="Ordenar obras" data-change-action="a8b9d0e58fed6"><option value="recent">Últimos cambios</option><option value="title">Título A–Z</option><option value="author">Autor A–Z</option><option value="old">Más antiguas</option></select><output id="workCount">${items.length} de ${items.length}</output></div>${batchTools()}<div id="workRows">${items.map((w, j) => `<div class="row item" data-work-state="${w.state}" data-index="${j}"><input class="workChoice" type="checkbox" value="${j}" data-change-action="chooseWork" aria-label="Seleccionar ${esc(w.title || "obra sin título")}"><img loading="lazy" decoding="async" src="${esc(w.cover)}" alt="${esc("Portada de " + (w.title || "publicación"))}"><strong>${esc(w.title || "Sin título")} · ${esc(w.author.name)}</strong><span class="stateTag">${workState(w)}</span>${w.seriesId ? " · T" + w.season + " / " + w.episode : ""}${w.state === "REVIEW" && w.authorId === user.id ? `<button data-action="a130416ee489e" data-click-args="${esc(JSON.stringify([w.id]))}">Notas privadas</button>` : ""}${w.scheduled ? " · " + localDate(w.scheduled) : ""}${w.state === "DRAFT" && w.kind === "Libro" && w.authorId === user.id ? `<button class="pill" data-action="a18d6d0f877c0" data-click-args="${esc(JSON.stringify([w.id]))}">Copiar a mesa</button>` : ""}${w.state === "DRAFT" && w.authorId === user.id ? '<a href="#editar/' + w.id + '">Editar</a>' : ""}${w.state === "PUBLISHED" ? `<a class="pill" href="#difusion/${encodeURIComponent(w.id)}" aria-label="Estadísticas de ${esc(w.title)}">Estadísticas</a><button class="pill" data-action="aa51855fb3238" data-click-args="${esc(JSON.stringify([w.id]))}">Crear para redes</button>` : ""}${w.state === "PUBLISHED" && ["Opinión", "Panfleto"].includes(w.kind) && w.authorId === user.id ? `<form data-path="blog-draft/${w.id}"><input type="hidden" name="updated" value="${w.updated}"><button class="pill" value="draft">Retirar a borrador para editar</button></form>` : ""}${root ? reviewButton(j) : ""}</div>`).join("")}</div><div id="workPages"></div>${blog ? "" : `<h3>Pedidos</h3><a class="pill" href="#ventas">Consultar ventas y liquidaciones →</a>`}</div></div>`;
}
async function panelWork(id) {
  return (await api("panel-editor?obra=" + encodeURIComponent(id))).works[0];
}
async function review(j) {
  const w = await panelWork(panelData.works[j].id);
  popup(
    `<h2>${esc(w.title)}</h2>${money(w)} · ${esc(w.kind)}${coverFigure(w)}<p>${esc(w.summary)}</p><div class="articleBody">${w.articleHtml || formatText(w.content)}</div>${gallery(w)}<button class="pill" data-mousedown-action="abd918239af80" data-action="aa23d24bfa86d" data-click-args="${esc(JSON.stringify([w.id]))}">Anotar selección · Notas privadas</button><form data-path="review/${w.id}">${w.state === "REVIEW" ? '<label>Programar publicación · hora local (opcional)<input type="datetime-local" name="scheduled"></label><small>Deja la fecha vacía para publicar ahora. La programación se activa al pulsar Publicar.</small>' : ""}<input type="hidden" name="updated" value="${w.updated}">${w.cents ? '<label>Muestra autorizada · máximo 1.500 palabras<textarea name="sampleText" required>' + esc(w.sampleText) + "</textarea></label>" : ""}<label>Puntuación editorial<input name="score" type="number" step="0.1" min="1" max="5" value="${w.score ?? ""}"></label><label>Destacar en inicio<input type="checkbox" name="featured" ${w.featured ? "checked" : ""}></label><button class="btn" value="PUBLISHED">Publicar</button><button class="pill" value="DRAFT">Devolver a borrador</button><button value="HIDDEN">Ocultar</button></form>`,
  );
}
function passwordForm() {
  popup(
    '<h2>Cambiar contraseña</h2><form data-path="password">' +
      input("current", "Contraseña actual", "", "password") +
      input(
        "password",
        "Nueva contraseña de 14 a 200 caracteres",
        "",
        "password",
      ) +
      '<button class="btn">Guardar y cerrar sesiones</button></form>',
  );
}
function profile() {
  popup(
    '<h2>Perfil</h2><form data-path="profile">' +
      input("name", "Nombre público", user.name) +
      input("bio", "Biografía", user.bio) +
      input("website", "Web · https://", user.website, "url").replace(
        " required",
        "",
      ) +
      input("city", "Ciudad", user.city).replace(" required", "") +
      input("country", "País", user.country).replace(" required", "") +
      `<label>Hasta seis enlaces · uno por línea<textarea name="links" rows="4" placeholder="Mi blog | https://ejemplo.org">${esc((user.links || []).map((x) => x.label + " | " + x.href).join("\n"))}</textarea></label>` +
      '<label>Banner horizontal<input name="banner" type="file" accept="image/png,image/jpeg,image/webp"></label>' +
      imageField +
      '<button class="btn">Guardar</button></form>',
  );
}
function newUser() {
  popup(
    '<h2>Crear escritor</h2><form data-path="users">' +
      input("name", "Nombre") +
      input("email", "Correo", "", "email") +
      input("password", "Contraseña · mínimo 14 caracteres", "", "password") +
      '<label>Especialidad<select name="craft">' +
      options(crafts) +
      '</select></label><button class="btn">Crear cuenta</button></form>',
  );
}
async function logout() {
  await api("logout", {});
  location.replace("/");
}
bindUIEvent(document, "submit", async (e) => {
  e.preventDefault();
  const f = e.target,
    path = f.dataset.path;
  if (f.dataset.mfa) return submitMfa(f);
  if (f.dataset.management) return deskSubmit(f);
  if (f.dataset.new) return newSubmit(f);
  if (f.syncColumn) {
    f.syncColumn();
    if (!f.elements.content.value.trim())
      return popup("Escribe el cuerpo de la publicación.");
  }
  const d = new FormData(f),
    a = e.submitter.value;
  let body = Object.fromEntries(d);
  if (["works", "profile"].includes(path)) {
    d.set("action", a);
    body = d;
  }
  if (path.startsWith("review/"))
    body = {
      updated: body.updated,
      sampleText: body.sampleText,
      score: body.score ? Number(body.score) : null,
      featured: !!body.featured,
      scheduled: body.scheduled ? new Date(body.scheduled).toISOString() : null,
      state: a,
    };
  if (path === "works") {
    if (f.elements.image?.files[0]?.size > 5000000)
      return popup("La portada supera los 5 MB.");
    if (Number(d.get("price")) > 0 && f.dataset.imported === "full")
      return popup(
        "Vuelve a importar el archivo con el precio ya establecido para generar solo una muestra.",
      );
    if (
      Number(d.get("price")) > 0 &&
      !confirm(
        "¿Confirmas que el campo Muestra pública contiene únicamente fragmentos autorizados?",
      )
    )
      return;
  }
  if (path === "works") {
    if (f.sending) return;
    f.sending = true;
    f.inert = true;
    if (!(await f.beforeSubmit())) {
      f.sending = false;
      f.inert = false;
      return popup(
        "Otra versión está guardada. Descarga la copia de esta pestaña antes de continuar.",
      );
    }
    d.set("id", f.elements.id.value);
    d.set("updated", f.elements.updated.value);
    if (!f.elements.id.value) d.set("newKey", f.newKey);
    if (!f.elements.image.files.length) d.delete("image");
  }
  e.submitter.disabled = true;
  try {
    const result = await api(path, body);
    if (path === "google") return location.assign(result.url);
    if (["recover", "backup", "password"].includes(path)) {
      if (path !== "backup") {
        user = null;
        history.replaceState(null, "", "/");
        await load();
        await render();
      }
      return showCode(result.backup);
    }
    if (path === "register") return verifyReaderForm(body.email);
    if (path === "verify-reader") {
      dlg.close();
      await load();
      history.replaceState(null, "", "/#biblioteca");
      await render();
      return showCode(result.backup);
    }

    if (f.dataset.key) {
      f.completed = true;
      f.detach?.();
      sessionStorage.removeItem(f.dataset.key);
    }
    if (path.startsWith("comments/")) {
      f.reset();
      replyTo("");
      return popup("Gracias. Tu respuesta está pendiente de moderación.");
    }

    dlg.close();
    await load();
    const blog =
      f.matches(".columnStudio") ||
      path.startsWith("blog-draft/") ||
      location.hash === "#panel-blog";
    go(user?.role === "READER" ? "biblioteca" : blog ? "panel-blog" : "panel");
    if (path === "users") popup("Cuenta creada.");
  } catch (err) {
    let msg =
      f.querySelector("output") ||
      f.appendChild(document.createElement("output"));
    msg.textContent = err.message;
  } finally {
    f.sending = false;
    f.inert = false;
    if (f.isConnected && !f.completed) f.resume?.();
    e.submitter.disabled = false;
  }
});
const realSections = [
  "editorial",
  "publicar",
  "herramientas",
  "autores",
  "convocatorias",
];
let announcedRoute = null;
function announceRoute() {
  const route = location.pathname + location.search + location.hash;
  if (route === announcedRoute) return;
  const heading = main.querySelector("h1") || main;
  heading.setAttribute("tabindex", "-1");
  if (announcedRoute !== null && !dlg.open)
    heading.focus({ preventScroll: true });
  const region = document.getElementById("routeAnnouncement");
  if (region) region.textContent = heading.textContent.trim() || document.title;
  announcedRoute = route;
}
async function render() {
  if (user?.requiresMfa) {
    main.innerHTML =
      '<section class="wrap"><h1>Verifica tu acceso</h1><p>Completa la autenticación de dos factores para continuar.</p><button class="btn" data-action="a4baa4430e324">Continuar</button><button data-action="ab079fbffe9c9">Cerrar sesión</button></section>';
    window.finishInitialLoading?.();
    announceRoute();
    mfaAccess();
    return;
  }

  const legacy = location.hash.slice(1);
  if (realSections.includes(legacy))
    history.replaceState(null, "", "/" + legacy);

  const frame = ++version,
    [r, id] = (
      location.hash.slice(1) ||
      (location.pathname.startsWith("/obra/")
        ? "ficha"
        : location.pathname.startsWith("/autor/")
          ? "autor/" + location.pathname.split("/")[2]
          : location.pathname === "/catalogo"
            ? "catalogo"
            : ["/revista", "/blog"].includes(location.pathname)
              ? "revista"
              : realSections.includes(location.pathname.slice(1))
                ? location.pathname.slice(1)
                : "inicio")
    ).split("/");
  const scope = scopeForRoute();
  if (scope !== scopedCatalog) {
    const data = await api(
      scope
        ? "catalog?" + scope
        : r === "catalogo" || r === "buscar"
          ? "catalog?pagina=1" + (r === "buscar" ? "&ambito=todo" : "")
          : "catalog",
    );
    if (version !== frame) return;
    scopedCatalog = scope;
    setCatalog(data);
  }
  if (!scope && catalogPage && r !== "catalogo" && r !== "buscar") {
    await completeCatalog();
    if (version !== frame) return;
  }
  const active = $('form[data-path="works"]');
  if (active && !active.completed && ["panel", "panel-blog"].includes(r)) {
    await active.flush();
    if (version !== frame) return;
  }
  if (
    catalogPage &&
    (r === "catalogo" || r === "buscar") &&
    !!catalogPage.all !== (r === "buscar")
  ) {
    const data = await api(
      "catalog?pagina=1" + (r === "buscar" ? "&ambito=todo" : ""),
    );
    if (version !== frame) return;
    setCatalog(data);
  }
  const w = works.find((x) => url(x) === location.pathname);
  nav.innerHTML = Object.entries({
    inicio: "Inicio",
    catalogo: "Catálogo",
    blog: "Blog",
    autores: "Autores",
    editorial: "Editorial",
    publicar: "Publica con nosotros",
    herramientas: "Herramientas",
  })
    .map(
      ([k, v]) =>
        `<a href="${["catalogo", "blog", ...realSections].includes(k) ? "/" + k : "#" + k}" ${r === k || (k === "blog" && r === "revista") ? 'aria-current="page"' : ""} class="${r === k || (k === "blog" && r === "revista") ? "on" : ""}">${v}</a>`,
    )
    .join("");
  let inner = "",
    full = "";
  document.title =
    (w && ["ficha", "leer"].includes(r)
      ? w.title
      : {
          catalogo: "Catálogo",
          revista: "Blog abierto",
          autor: works.find((x) => x.authorId === id)?.author.name,
        }[r] || "Editorial independiente") + " · No Para Todos";
  switch (r) {
    case "catalogo":
    case "buscar":
      inner = explore();
      break;
    case "enlaces":
      inner = linkPage(id);
      break;
    case "difusion":
      if (!user) {
        access();
        inner = "Acceso reservado";
      } else if (user.role === "READER") inner = "Panel reservado a escritores";
      else
        try {
          inner = await audienceView(id);
        } catch (err) {
          inner = esc(err.message);
        }
      break;
    case "clubes":
    case "ediciones":
      inner = await folioPage(r, id);
      break;
    case "revista":
      filteredPosts = null;
      full = magazine();
      break;
    case "guardados":
      inner =
        "<h1>Guardados</h1>" +
        annotationShelf() +
        cards(works.filter((w) => item("fav", w.id)));
      break;
    case "autores":
      inner = writersGrid();
      break;
    case "autor":
      inner = writerPage(id);
      break;
    case "editorial":
      full = '<section class="wrap"><h1>La editorial</h1></section>' + about();
      break;
    case "mesa":
      if (!user) {
        access();
        inner = "Acceso reservado";
      } else if (!id || /^[a-z0-9_-]+$/i.test(id)) {
        try {
          inner = await pressPage(id);
        } catch (err) {
          inner = esc(err.message);
        }
      }
      break;
    case "convocatorias":
      inner = await callsPage();
      break;
    case "publicar":
      inner =
        '<h1>Publica con nosotros</h1><a class="btn" href="/convocatorias">Ver convocatorias y concursos →</a><p>La publicación es gratuita. Solicita tu cuenta al equipo editorial. Los libros siguen revisión editorial. Las columnas y panfletos de autores autorizados se publican directamente en el blog.</p><button class="btn" data-action="a7e6e22581d79">Acceder</button>' +
        (contact
          ? '<p><a class="pill" href="https://wa.me/' +
            contact +
            '?text=Hola%2C%20quisiera%20publicar%20mi%20obra">Solicitar cuenta por WhatsApp ↗</a></p>'
          : "");
      break;
    case "herramientas":
      inner = `<div class="label">Herramientas · No Para Todos</div><h1>De la escritura a la lectura</h1><div class="split"><section class="section"><div class="label">01 · Para autores</div><h2>Escribiendo</h2><p>Exporta tu libro como EPUB desde Escribiendo. En la mesa editorial podrás revisar el índice e incorporar el texto a un original privado antes de enviarlo a evaluación.</p>${user && user.role !== "READER" ? '<button class="btn" data-action="a9f4c0392695a">Importar desde Escribiendo</button><a class="pill" href="#mesa">Mesa editorial</a>' : user ? '<a class="pill" href="/convocatorias">Ver convocatorias</a>' : '<button class="btn" data-action="a7e6e22581d79">Acceder como escritor</button>'}</section><section class="section"><div class="label">02 · Para lectores</div><h2>Lee.pe</h2><p>Descarga una lectura gratuita en EPUB o PDF. En Lee.pe para Android, impórtala desde Descargas para leerla o escucharla sin conexión.</p><a class="btn" href="#catalogo">Explorar catálogo</a></section></div><h2>Para llevar en tu biblioteca</h2>${
        works
          .filter((w) => !w.cents)
          .slice(0, 6)
          .map(
            (w) =>
              `<div class="item row between"><a href="${url(w)}">${esc(w.title)} · ${esc(w.author.name)}</a><button class="pill" data-action="aa1eba9f1d0ca" data-click-args="${esc(JSON.stringify([w.id]))}">Leer en Lee.pe</button></div>`,
          )
          .join("") || "<p>Aún no hay lecturas gratuitas.</p>"
      }`;
      break;
    case "verificar":
      inner = "Verifica tu correo";
      verifyReaderForm();
      break;
    case "recuperar":
      inner = "Recuperar acceso";
      await recover();
      break;
    case "lectores":
      inner = await readerPage();
      break;
    case "lector":
      inner = await readerPage(id);
      break;
    case "privado":
      inner = await privateView(id);
      break;
    case "serie":
      inner = await seriesPage(id);
      break;
    case "biblioteca":
      if (user) {
        await syncShelf(true);
        inner = libraryView();
      } else {
        inner = "Inicia sesión para sincronizar tu biblioteca.";
        access();
      }
      break;
    case "lanzamiento":
    case "portada":
    case "ventas":
      if (!user) {
        access();
        inner = "Acceso reservado";
      } else if (
        ["portada", "lanzamiento"].includes(r)
          ? chief()
          : user.role !== "READER"
      )
        inner =
          r === "lanzamiento"
            ? await launchView()
            : r === "portada"
              ? await frontView()
              : await salesView(id);
      else inner = "Acceso reservado";
      break;
    case "panel":
    case "exportar":
    case "importar-medium":
    case "panel-blog":
    case "columna":
    case "editar":
      if (!user) {
        access();
        inner = "Acceso reservado";
      } else if (user.role === "READER")
        inner =
          r === "panel"
            ? libraryView()
            : '<a href="/publicar">Solicitar acceso de escritor →</a>';
      else if (r === "exportar")
        inner =
          '<a href="#panel">← Mi panel</a><h1>Exportar mis publicaciones</h1><div id="exportLibrary">Preparando el archivo…</div>';
      else if (r === "importar-medium")
        inner =
          '<a href="#panel-blog">← Mi blog</a><h1>Importar publicaciones</h1><div id="mediumImport">Cargando importador…</div>';
      else if (["panel", "panel-blog"].includes(r))
        inner = await panel(r === "panel-blog" ? "blog" : "editorial");
      else {
        panelData = await api(
          "panel-editor" + (id ? "?obra=" + encodeURIComponent(id) : ""),
        );
        inner =
          r === "columna"
            ? column()
            : editor(panelData.works.find((x) => x.id === id));
      }
      break;
    case "ficha":
    case "continuar":
    case "leer":
      full = w
        ? w.kind === "Libro" && r === "ficha"
          ? detail(w)
          : await read(w)
        : "Publicación no disponible";
      break;
    default:
      full = home();
  }
  if (frame !== version) return;
  $('form[data-path="works"]')?.detach?.();
  $(".columnStudio")?.dispose?.();
  main.innerHTML = full || '<section class="wrap">' + inner + "</section>";
  if (sessionUnavailable)
    main.insertAdjacentHTML(
      "afterbegin",
      '<p role="status" class="sessionWarning">No pudimos comprobar tu sesión. Puedes seguir leyendo. <a href="">Reintentar conexión</a></p>',
    );
  const exporter = $("#exportLibrary");
  if (exporter)
    import("/export-library.js")
      .then((m) => m.mountExport(exporter, api))
      .catch(() => {
        exporter.textContent =
          "No se pudo cargar la exportación. Recarga la página.";
      });
  const importer = $("#mediumImport");
  if (importer)
    import("/medium.js")
      .then((m) => {
        if (importer.isConnected) m.mountMedium(importer, api);
      })
      .catch(() => {
        importer.textContent =
          "No se pudo cargar el importador. Recarga la página.";
      });
  if ($("#workRows")) filterWorks();
  if (r === "portada" && $("#frontFields")) frontPreview();
  if (r === "ventas") refreshRate($("[data-management=rate]"));
  hydrate(main, w?.linkedBooks);
  contents(main);
  if ($("#annotations") && w) {
    if (
      user &&
      !item("progress", w.id) &&
      !["Terminado", "Abandonado"].includes(item("status", w.id))
    ) {
      api("library", {
        userId: user.id,
        kind: "progress",
        target: w.id,
        on: true,
        value: step + ":0",
        initial: true,
      }).catch(() => {
        /* Se reintentará al avanzar. */
      });
    }
    setReading();
    paintMarks(w.id);
    setupReadingBar();
  }
  if (r === "continuar" && w && item("progress", w.id) && $(".essay .prose")) {
    const text = $(".essay .prose"),
      percent = Number(item("progress", w.id).split(":")[1]);
    history.replaceState(null, "", url(w) + "#leer");
    requestAnimationFrame(() =>
      window.scrollTo({
        top: Math.max(
          0,
          text.getBoundingClientRect().top +
            scrollY +
            (text.offsetHeight * percent) / 100 -
            innerHeight,
        ),
        behavior: "instant",
      }),
    );
  }
  activateEditor();
  monitorWork(w, r);
  tickLaunch();
  setup();
  window.finishInitialLoading?.();
  if (
    r === "catalogo" &&
    id &&
    [...$("#genre").options].some((x) => encodeURIComponent(x.value) === id)
  ) {
    $("#genre").value = decodeURIComponent(id);
    filter();
  } else if (
    (r === "buscar" || r === "catalogo") &&
    location.hash &&
    (!catalogPage || catalogPage.total > 12)
  )
    filter();
  if (
    r === "revista" &&
    blogIndex &&
    (stream !== "Recientes" || topic || query)
  )
    updateBlog();
  if (r === "herramientas")
    document.querySelectorAll("main .section").forEach((el, i) => {
      if (toolLinks[i]) {
        let link = document.createElement("a");
        link.href = toolLinks[i];
        link.textContent = "Abrir herramienta →";
        link.className = "pill";
        el.append(link);
      }
    });
  announceRoute();
}
bindUIEvent(window, "hashchange", () => {
  dlg.close();
  step = 0;
  render();
  scrollTo(0, 0);
});
document.addEventListener("click", (e) => {
  if (e.target.closest("dialog a")) dlg.close();
});
if (typeof window !== "undefined" && document.currentScript) {
  window.setInterval(async () => {
    if (
      !user ||
      document.hidden ||
      dlg.open ||
      $("main form") ||
      location.hash === "#columna" ||
      location.hash.startsWith("#editar")
    )
      return;
    const prior = JSON.stringify(shelf);
    try {
      await syncShelf(true);
      if (
        prior !== JSON.stringify(shelf) &&
        location.hash === "#biblioteca" &&
        !dlg.open
      )
        await render();
    } catch {
      /* La siguiente sincronización recupera los cambios tras una desconexión. */
    }
  }, 90000);
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) location.reload();
  });
}
load(true)
  .then(render)
  .then(() => {
    const messages = {
      "#google-error": "No se completó el acceso. Intenta nuevamente.",
      "#google-cancelado": "Se canceló el inicio con Google.",
      "#google-vincular":
        "Ya tienes una cuenta. Entra con tu contraseña y elige Mi biblioteca → Vincular Google.",
      "#google-correo":
        "Usa la cuenta de Google con el mismo correo de tu cuenta editorial.",
    };
    if (messages[location.hash]) {
      popup(messages[location.hash]);
      history.replaceState(null, "", "/");
    }
  })
  .catch(() => window.finishInitialLoading?.(true));

function hydrate(root, linkedBooks = []) {
  for (const block of root.querySelectorAll(
    ".articleBody section[data-block]",
  )) {
    const link = block.querySelector("a[href]");
    if (block.dataset.ready) continue;
    block.dataset.ready = "true";
    if (!link) continue;
    const kind = block.dataset.block;
    if (kind === "book") {
      const w = [...linkedBooks, ...works].find(
        (x) => x.kind === "Libro" && url(x) === link.getAttribute("href"),
      );
      if (w)
        block.innerHTML = `<a class="shelf" href="${url(w)}"><img src="${esc(w.cover)}" alt="${esc(w.coverAlt || "Portada de " + w.title)}"><span><strong>${esc(w.title)}</strong><br>${esc(w.author.name)} · ${money(w)}<br>Ver libro ↗</span></a>`;
    } else if (link.protocol === "https:") {
      const id = link.href.match(/^https:\/\/youtu\.be\/([\w-]{11})$/)?.[1];
      if (kind === "video" && id) {
        const play = document.createElement("button");
        play.textContent = "▶ Reproducir en YouTube · " + link.textContent;
        bindUIEvent(play, "click", () => {
          const frame = document.createElement("iframe");
          frame.title = play.textContent;
          frame.allowFullscreen = true;
          frame.src = "https://www.youtube-nocookie.com/embed/" + id;
          play.replaceWith(frame);
        });
        block.replaceChildren(play);
      } else if (kind === "audio") {
        const audio = document.createElement("audio");
        audio.controls = true;
        audio.preload = "none";
        audio.src = link.href;
        block.append(audio);
      } else if (kind === "link") {
        const host = document.createElement("small");
        host.textContent = link.hostname + " ↗";
        block.append(host);
      }
    }
  }
}
function leadStory() {
  const w = blogIndex
    ? feedRows(blogIndex.voices)[0]
    : mag().find((x) => x.featured) || mag()[0];
  if (!w || stream !== "Recientes") return "";
  return `<a class="leadStory" ${query || topic ? "hidden" : ""} href="${url(w)}"><img src="${esc(w.cover)}" alt="${esc(w.coverAlt || "Portada de " + w.title)}"><div><span class="label">En portada · ${esc(w.genre)}</span><h2>${esc(w.title)}</h2><p>${esc(w.summary)}</p><strong>${esc(w.author.name)}　↗</strong></div></a>`;
}
function writersGrid() {
  return (
    '<div class="label">Comunidad editorial</div><h1>Autores</h1><div class="voices">' +
    [...new Set(works.map((w) => w.authorId))]
      .map((id, i) => {
        const list = works.filter((w) => w.authorId === id),
          a = list[0].author;
        return `<article><a href="/autor/${id}"><img class="banner" alt="${esc("Portada del perfil de " + a.name)}" src="${esc(a.banner || "/revista" + (i % 4) + ".webp")}">${avatar(a)}<h2>${esc(a.name)}</h2><p>${esc(a.bio)}</p></a><div class="row between">${list.length} obra${list.length === 1 ? "" : "s"} ${followButton(id)}</div></article>`;
      })
      .join("") +
    "</div>"
  );
}
function writerPage(id) {
  const list = works.filter((w) => w.authorId === id),
    a = list[0]?.author;
  if (!a) return "Autor no disponible";
  const books = list.filter((w) => w.kind === "Libro"),
    posts = list.filter((w) => w.kind !== "Libro");
  const total = catalogPage?.total ?? list.length;
  const selected = list.find((w) => w.featured) || rank(list)[0];
  const spotlight =
    list.length > 1
      ? `<a class="profilePick" href="${url(selected)}"><img src="${esc(jacketSource(selected.cover))}" alt="${esc(selected.coverAlt || selected.title)}"><span><small>${selected.featured ? "Selección editorial" : "Para empezar"}</small><strong>${esc(selected.title)}</strong><small>${esc(selected.genre)} · ${money(selected)} →</small></span></a>`
      : "";
  return `<div class="writer"><img class="banner" src="${esc(a.banner || "/revista0.webp")}" alt="${esc("Portada del perfil de " + a.name)}">${avatar(a)}<div class="row profileTitle"><h1>${esc(a.name)}</h1>${followButton(id)}</div><div class="profileMeta">${esc([a.city, a.country, total + " " + (total === 1 ? "publicación" : "publicaciones")].filter(Boolean).join(" · "))}</div>${a.bio ? `<p>${esc(a.bio)}</p>` : ""}${personalLinks(a)}${a.website ? `<a href="${esc(a.website)}" rel="noopener nofollow" target="_blank">Sitio del autor ↗</a>` : ""}
 ${spotlight}
 <div class="finderInputs profileFinder" data-author="${esc(id)}" data-kind="all">
 <input type="search" maxlength="150" id="profileQuery" aria-label="Buscar publicaciones de este autor" placeholder="Buscar en este perfil" data-input-action="findProfile">
 <select id="profileOrder" aria-label="Ordenar publicaciones" data-change-action="findProfile"><option value="editorial">Selección editorial</option><option value="recent">Recientes</option><option value="short">Menor duración</option><option value="title">Título A–Z</option></select></div>
 <output id="profileCount"></output>
 <div class="tabs">${[
   ["all", "Todo", total],
   ["books", "Libros", catalogPage?.books ?? books.length],
   ["posts", "Blog", total - (catalogPage?.books ?? books.length)],
 ]
   .filter((x) => x[2])
   .map(
     ([key, label, items]) =>
       `<button class="${key === "all" ? "current" : ""}" aria-pressed="${key === "all"}" data-action="aee4d6a6be15b" data-click-args="${esc(JSON.stringify([key]))}">${label} · ${items}</button>`,
   )
   .join("")}</div>
 <div id="books">${books.length ? cards(books) : ""}</div><div id="posts">${posts.map(storyCard).join("")}</div><div id="profilePages">${catalogPage ? pageLinks(catalogPage.page, catalogPage.total) : ""}</div></div>`;
}
function filterWriter(btn, k) {
  for (const b of btn.parentElement.children) {
    b.classList.toggle("current", btn === b);
    b.setAttribute("aria-pressed", String(btn === b));
  }
  $(".profileFinder").dataset.kind = k;
  searchProfile();
}
let profileRequest;
async function searchProfile(page = 1) {
  const { author, kind } = $(".profileFinder").dataset;
  const term = fold($("#profileQuery").value);
  const by = $("#profileOrder").value;
  let count, rows;
  if (catalogPage?.total > 12) {
    const panel = $(".profileFinder");
    profileRequest?.abort();
    const request = (profileRequest = new AbortController());
    const params = new URLSearchParams({
      autor: author,
      pagina: page,
      q: term,
      kind,
      sort: by,
    });
    try {
      const data = await api("catalog?" + params, undefined, request.signal);
      if (!panel.isConnected || request.signal.aborted) return;
      rows = data.works;
      count = data.pagination.found;
      $("#profilePages").innerHTML = pageLinks(page, count, "profilePage");
    } catch (err) {
      if (!request.signal.aborted) notify(err);
      return;
    }
  } else {
    rows = works.filter(
      (w) =>
        w.authorId === author &&
        (kind === "all" || (kind === "books") === (w.kind === "Libro")) &&
        fold(
          [w.title, w.summary, w.genre, ...(w.tags || [])].join(" "),
        ).includes(term),
    );
    if (by === "title")
      rows.sort((a, b) => a.title.localeCompare(b.title, "es"));
    if (by === "recent")
      rows.sort((a, b) => Date.parse(b.created) - Date.parse(a.created));
    if (by === "short") rows.sort((a, b) => a.minutes - b.minutes);
    count = rows.length;
  }
  $("#profileCount").textContent = count
    ? count + (count === 1 ? " publicación" : " publicaciones")
    : "No hay coincidencias en este perfil.";
  const titles = rows.filter((w) => w.kind === "Libro");
  $("#books").hidden = kind === "posts";
  $("#posts").hidden = kind === "books";
  $("#books").innerHTML = titles.length ? cards(titles) : "";
  $("#posts").innerHTML = rows
    .filter((w) => w.kind !== "Libro")
    .map(storyCard)
    .join("");
}
function promote(id, campaign) {
  const w = works.find((x) => x.id === id);
  const selection = window.getSelection().toString().trim();
  if (w)
    import("/social.js")
      .then((m) =>
        m.openStudio(
          w,
          selection,
          location.origin +
            url(w) +
            (campaign ? "?camp=" + encodeURIComponent(campaign) : ""),
          money(w),
          popup,
        ),
      )
      .catch(() =>
        popup("No se pudo abrir el diseñador. Vuelve a intentarlo."),
      );
}

function mfaAccess() {
  if (user.totpEnabled) {
    popup(
      '<h2>Verificación de dos factores</h2><form data-mfa="verify"><label>Código de tu autenticador<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required></label><button class="btn">Verificar acceso</button><output></output></form><details><summary>Perdí el autenticador</summary><form data-mfa="recover"><label>Código de respaldo de segundo factor<input name="code" required autocomplete="off"></label><button class="pill">Recuperar y configurar de nuevo</button><output></output></form></details>',
    );
  } else
    popup(
      '<h2>Configura tu autenticador</h2><p>Guarda después los códigos de respaldo en un lugar privado.</p><form data-mfa="start">' +
        (user.googleOnly
          ? ""
          : input("current", "Contraseña actual", "", "password")) +
        '<button class="btn">Preparar autenticador</button><output></output></form>',
    );
}
async function submitMfa(f) {
  if (f.inert) return;
  f.inert = true;
  try {
    const action = f.dataset.mfa,
      data = Object.fromEntries(new FormData(f));
    const result = await api("mfa-" + action, data);
    if (action === "start") {
      popup(
        "<h2>Añade tu cuenta al autenticador</h2><p>Escanea el QR con tu aplicación de autenticación e introduce el código de seis dígitos que aparece en ella.</p>" +
          `<img class="authQr" src="${esc(result.qr)}" alt="Código QR para configurar el autenticador de No Para Todos" width="240" height="240">` +
          "<details><summary>Configurar con clave manual</summary><p>Usa TOTP de seis dígitos con cambio cada 30 segundos.</p><code class='authKey'>" +
          esc(result.secret) +
          '</code></details><form data-mfa="confirm"><label>Código de seis dígitos<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required></label><button class="btn">Activar autenticador</button><output></output></form>',
      );
      return;
    }
    dlg.close();
    await load();
    await render();
    if (result.codes)
      popup(
        '<h2>Guarda tus códigos de respaldo</h2><p>Estos códigos permiten recuperar el segundo factor después de iniciar sesión con tu contraseña o Google. Solo se muestran ahora. Al usar uno se invalidará el conjunto y tendrás que configurar un nuevo autenticador.</p><pre class="backup">' +
          result.codes.map(esc).join("\n") +
          "</pre>",
      );
  } catch (err) {
    if (f.isConnected) f.querySelector("output").textContent = err.message;
    else notify(err);
  } finally {
    f.inert = false;
  }
}

function verifyReaderForm(address = "") {
  popup(
    '<h2>Verifica tu correo</h2><p>Si el correo admite registro, recibirás un código válido durante 15 minutos. Si ya tienes cuenta, puedes acceder o recuperar tu contraseña.</p><form data-path="verify-reader">' +
      input("email", "Correo", address, "email") +
      input("code", "Código recibido por correo", "", "text") +
      '<button class="btn">Verificar y activar cuenta</button></form><button data-action="a78bf75abd1eb">Solicitar otro código</button><button data-action="a7e6e22581d79">Acceder</button>',
  );
}

function reviewButton(j) {
  return `<button class="pill" data-action="a88be2d1af47d" data-click-args="${esc(JSON.stringify([j]))}">Revisar</button>`;
}
