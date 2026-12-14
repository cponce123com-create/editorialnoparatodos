const $ = (s) => document.querySelector(s),
  main = $("main"),
  nav = $("nav"),
  dlg = $("dialog");
function popup(html) {
  dlg.innerHTML =
    '<button style="float:right;font-size:24px" aria-label="Cerrar" onclick="dlg.close()">×</button><div style="display:grid;gap:17px;padding:14px">' +
    html +
    "</div>";
  dlg.showModal();
}
function stage(i) {
  return `<div class="stage"><div class="book"><div class="spine">${titles[i]} · NPT</div><div class="pages"></div><div class="back">${esc(works[i].summary.slice(0, 130))}<b>NO PARA TODOS.</b></div><img src="${works[i].cover}" alt="${titles[i]}"><div class="edge"></div></div><div class="rotate"><button onclick="rotate(0)" aria-label="Portada">↶</button><input aria-label="Ángulo del libro" type="range" min="-180" max="180" oninput="rotate(+this.value)"><button onclick="rotate(angle===180?0:angle===90?180:90)" style="font-size:13px">Girar libro ⟳</button></div></div>`;
}
function rotate(n) {
  angle = Math.min(180, Math.max(-180, n));
  $(".book").style.transform =
    "rotateY(" +
    angle +
    "deg) rotateZ(" +
    (Math.abs(angle) < 60 ? 2 : 0) +
    "deg)";
  $(".rotate input").value = angle;
}
function setup() {
  const b = $(".book");
  if (!b) return;
  rotate(28);
  b.onpointerdown = (e) => {
    b.setPointerCapture(e.pointerId);
    let x = e.clientX,
      a = angle;
    b.style.transition = "none";
    b.onpointermove = (f) => rotate(a + (f.clientX - x) * 1.1);
    b.onlostpointercapture = () => {
      b.onpointermove = null;
      b.style.transition = "";
    };
  };
}
function landscape() {
  const c = $("canvas");
  if (!c) return;
  const ctx = c.getContext("2d"),
    w = (c.width = 1600),
    h = (c.height = 700),
    im = new Image();
  im.onload = () => {
    ctx.globalAlpha = 0.55;
    ctx.drawImage(im, 470, 190, 1180, 560);
    ctx.globalAlpha = 1;
    for (const g of [
      ctx.createLinearGradient(730, 0, 1510, 0),
      ctx.createLinearGradient(0, 215, 0, 610),
    ]) {
      g.addColorStop(0, "#eee6d7");
      g.addColorStop(1, "#eee6d700");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.fillStyle = "#302b2420";
    for (let k = 0; k < 80000; k++)
      ctx.fillRect(Math.random() * w, Math.random() * h, 1, 1);
    for (let [x, y, s] of [
      [910, 180, 1],
      [830, 231, 0.65],
      [875, 208, 0.44],
      [1400, 142, 0.7],
      [1440, 119, 0.46],
    ]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(s, s);
      ctx.fillStyle = "#302b24";
      ctx.fill(
        new Path2D("M-22 -9 Q-6 -8 0 0 Q7 -9 21 -6 Q6 -5 0 5 Q-9 -5 -22 -9"),
      );
      ctx.restore();
    }
  };
  im.src = "/hills.webp";
}
function about() {
  return '<section class="section split"><h2>No todos los libros son para todos. <i class="red">Algunos son para ti.</i></h2><div><p>Somos una editorial independiente peruana. Acompañamos a nuevas voces a publicar sin costo y encontrar a sus primeros lectores.</p><a class="btn" href="#publicar">Publica con nosotros ↗</a></div></section>';
}
let contact,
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
async function api(path, data) {
  const form = data instanceof FormData;
  const r = await fetch(
    "/api/" + path,
    data
      ? {
          method: "POST",
          headers: {
            "X-Editorial": "1",
            ...(form ? {} : { "Content-Type": "application/json" }),
          },
          body: form ? data : JSON.stringify(data),
        }
      : {},
  );
  const body = await r.json();
  if (!r.ok) throw Error(body.error);
  return body;
}
async function load() {
  const data = await api("catalog");
  works = data.works;
  user = data.user;
  contact = data.contact;
  titles = works.map((w) => esc(w.title));
  $(".actions button").textContent = user ? "Mi panel ↗" : "Acceder ↗";
}
function access() {
  if (user) return go("panel");
  popup(
    '<h2>Acceder</h2><form data-path="login">' +
      input("email", "Correo", "", "email") +
      input("password", "Contraseña", "", "password") +
      '<button class="btn">Entrar</button></form>',
  );
}
function go(route) {
  if (location.hash === "#" + route) render();
  else location.hash = route;
}
function notify(err) {
  popup("<p>" + esc(err.message) + "</p>");
}
window.onunhandledrejection = (e) => notify(e.reason);
function cards(list) {
  return list.length
    ? '<div class="grid">' +
        list
          .map(
            (w) =>
              `<a class="card" href="${url(w)}"><img loading="lazy" src="${w.cover}" alt="${esc(w.title)}"><h3>${esc(w.title)}</h3>${esc(w.author.name)}<p>${money(w)}</p></a>`,
          )
          .join("") +
        "</div>"
    : "<p>Todavía no hay publicaciones en esta selección.</p>";
}
function tile(w) {
  return `<a class="story" href="${url(w)}"><figure><img loading="lazy" src="${w.cover}" alt=""></figure><span class="label">${esc(w.kind)}</span><h3>${esc(w.title)}</h3>${esc(w.author.name)} · Gratis ↗</a>`;
}
const books = () => works.filter((w) => w.kind === "Libro"),
  mag = () => works.filter((w) => w.kind !== "Libro");
function home() {
  const list = books(),
    m = mag(),
    w = works[featured] || list[0];
  if (!w)
    return (
      about() +
      '<section class="wrap"><h2>Próximas publicaciones</h2><p>Estamos preparando nuestra primera selección de lecturas.</p></section>'
    );
  const i = works.indexOf(w),
    links = m
      .map(
        (x) => `<a href="${url(x)}">　✳　${esc(x.title)} · Lectura libre　</a>`,
      )
      .join("");
  return `<section class="hero"><canvas></canvas><div class="copy"><div class="label">Destacado · ${esc(w.genre)}</div><h1>${titles[i]}</h1><a class="author" href="#autor/${w.authorId}">${esc(w.author.name)}</a><p>${esc(w.summary.slice(0, 200))}</p><div class="row"><a class="btn" href="${url(w)}#leer">${w.cents ? "Leer muestra" : "Leer gratis"}</a><a class="pill" href="${url(w)}">Ver ficha ↗</a></div><div class="row controls"><button class="circle" onclick="slide(-1)">←</button><button class="circle" onclick="slide(1)">→</button>${i + 1} / ${works.length}</div></div>${w.kind === "Libro" ? stage(i) : '<img style="width:100%;padding:25px" src="' + w.cover + '">'}</section>${links ? '<div class="rail"><span>' + links + "</span><span>" + links + "</span></div>" : ""}<section class="wrap"><div class="row between"><h2>Novedades</h2><a href="#catalogo">Catálogo completo →</a></div>${cards(list.slice(0, 6))}</section>${m.length ? '<section class="dark"><div class="row between"><h2>Revista abierta</h2><a href="#revista">Ver revista →</a></div><div class="stories">' + m.slice(0, 4).map(tile).join("") + "</div></section>" : ""}${about()}`;
}
function slide(d) {
  featured = (featured + d + works.length) % works.length;
  render();
}
function filter() {
  let q = $("#q").value.toLowerCase(),
    g = $("#genre").value;
  $("#results").innerHTML = cards(
    works.filter(
      (w) =>
        (!g || w.genre === g) &&
        (w.title + " " + w.author.name).toLowerCase().includes(q),
    ),
  );
}
function share(w) {
  const u = location.origin + url(w);
  return `<div class="row share"><a class="pill" rel="noopener" target="_blank" href="https://wa.me/?text=${encodeURIComponent(w.title + " " + u)}">WhatsApp ↗</a><a class="pill" rel="noopener" target="_blank" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(u)}">Facebook ↗</a><button class="pill" onclick="navigator.clipboard.writeText('${u}').then(()=>this.textContent='Copiado ✓')">Copiar enlace</button></div>`;
}
const buy = (w) =>
  w.cents
    ? `<button class="btn" onclick="purchase(this,'${w.id}')">Comprar por WhatsApp · ${money(w)}</button>`
    : `<a class="btn" href="/api/pdf/${w.id}" download>↓ Descargar PDF gratis</a>`;
async function purchase(btn, id) {
  btn.disabled = true;
  try {
    location.assign((await api("buy/" + id, {})).url);
  } finally {
    btn.disabled = false;
  }
}
function author(a) {
  return `<div class="row">${a.photo ? '<img class="portrait" src="' + a.photo + '">' : ""}<a class="author" href="#autor/${a.id}">${esc(a.name)} ↗</a></div>`;
}
function detail(w) {
  const i = works.indexOf(w);
  return `<section class="section split">${stage(i)}<div><div class="label">${esc(w.genre)} · ${w.cents ? "PDF + EPUB" : "PDF"}</div><h1>${titles[i]}</h1>${author(w.author)}<p>${esc(w.summary)}</p><div class="row"><a class="pill" href="#leer">${w.cents ? "Leer muestra" : "Leer completo"}</a>${buy(w)}</div>${share(w)}<br><button onclick="favorite('${w.id}')">${localStorage.getItem("fav" + w.id) ? "♥ Guardado" : "♡ Guardar"}</button></div></section><section class="wrap split"><div><h2>Sobre el autor</h2><p>${esc(w.author.bio)}</p></div>${rating(w)}</section>`;
}
function rating(w) {
  return `<div><p>Editorial ★ ${w.score ?? "Sin valorar"} · Lectores ★ ${w.average?.toFixed(1) ?? "—"} (${w.count})</p>Tu valoración<div class="stars">${[1, 2, 3, 4, 5].map((n) => `<button aria-label="${n} estrellas" onclick="vote('${w.id}',${n})">☆</button>`).join("")}</div></div>`;
}
function favorite(id) {
  let k = "fav" + id;
  localStorage.getItem(k)
    ? localStorage.removeItem(k)
    : localStorage.setItem(k, "1");
  render();
}
async function vote(id, stars) {
  await api("vote/" + id, { stars });
  await load();
  await render();
  popup("Tu valoración se guardó.");
}
async function read(w) {
  const parts = (await api("read/" + w.id)).content.split("\n---\n");
  return `<section class="${theme}"><article class="read"><div class="row between"><a href="${w.kind === "Libro" ? url(w) : "/#revista"}">← Volver</a><button onclick="size=Math.max(16,size-2);render()">A−</button><button onclick="size=Math.min(34,size+2);render()">A+</button><button onclick="theme=theme===''?'sepia':theme==='sepia'?'night':'';render()">◐ Fondo</button></div><h1>${esc(w.title)}</h1>${author(w.author)}${share(w)}<br>${w.kind === "Libro" ? "" : '<img style="width:100%" src="' + w.cover + '">'}<p>${w.cents ? "Muestra · Fragmento " + (step + 1) + " de " + parts.length : "Lectura íntegra"}</p><div class="prose" style="font:${size}px/1.75 Georgia">${esc(w.cents ? parts[step] : parts.join("\n\n"))}</div><br><div class="row">${w.cents && step ? '<button onclick="step--;render();scrollTo(0,0)">← Anterior</button>' : ""}${w.cents && step + 1 < parts.length ? '<button class="pill" onclick="step++;render();scrollTo(0,0)">Siguiente fragmento →</button>' : ""}${buy(w)}</div>${rating(w)}</article></section>`;
}
function input(k, label, v = "", type = "text") {
  return `<label>${label}<input name="${k}" type="${type}" value="${esc(v)}" required></label>`;
}
const imageField =
  '<label>Imagen pública · JPG, PNG o WebP hasta 5 MB<input type="file" name="image" accept="image/jpeg,image/png,image/webp"></label>';
function editor(w = {}) {
  return `<a href="#panel">← Mi panel</a><h1>Editar publicación</h1><form data-path="works"><input type="hidden" name="id" value="${w.id || ""}"><input type="hidden" name="updated" value="${w.updated || ""}">${input("title", "Título", w.title)}<label>Formato<select name="kind">${["Libro", "Opinión", "Panfleto", "Ensayo", "Relato", "Poema"].map((x) => "<option " + (w.kind === x ? "selected" : "") + ">" + x + "</option>").join("")}</select></label>${input("genre", "Género o tema", w.genre)}${input("price", "Precio en soles · 0 para acceso libre. Solo se venden libros.", (w.cents || 0) / 100)}${imageField}<label>Sinopsis<textarea name="summary" required maxlength="1500">${esc(w.summary)}</textarea></label><label>Texto público · En libros de pago pega SOLO fragmentos autorizados. Sepáralos con una línea que contenga --- . En obras gratuitas pega el texto completo.<textarea name="content" required maxlength="80000">${esc(w.content)}</textarea></label><button class="pill" value="draft">Guardar borrador</button><button class="btn" value="review">Enviar a revisión</button></form>`;
}
async function panel() {
  panelData = await api("panel");
  const root = user.role === "SUPERADMIN",
    { works: items, orders } = panelData;
  return `<div class="row between"><span class="label">${root ? "Superadmin" : "Escritor"}</span><button onclick="logout()">Cerrar sesión</button></div><h1>${esc(user.name)}</h1><div class="row"><a href="#editar" class="btn">+ Nueva publicación</a><button onclick="profile()">Mi perfil</button><button onclick="passwordForm()">Cambiar contraseña</button>${root ? '<button class="pill" onclick="newUser()">Crear escritor</button>' : ""}</div><div class="stats"><div>Publicaciones<b>${items.length}</b></div><div>En revisión<b>${items.filter((w) => w.state === "REVIEW").length}</b></div><div>Pedidos recientes<b>${orders.length}</b></div></div><h2>Obras</h2>${items.map((w, j) => `<div class="row item"><img src="${w.cover}"><strong>${esc(w.title)} · ${esc(w.author.name)}</strong>${{ REVIEW: "En revisión", DRAFT: "Borrador", PUBLISHED: "Publicado", HIDDEN: "Oculto" }[w.state]}${w.state === "DRAFT" && w.authorId === user.id ? '<a href="#editar/' + w.id + '">Editar</a>' : ""}${root ? '<button class="pill" onclick="review(' + j + ')">Revisar</button>' : ""}</div>`).join("")}<h3>Últimos pedidos (hasta 100)</h3>${orders.map((o) => `<div class="row item"><strong>${esc(o.work.title)} · ${money(o)}<br><small>${o.id}</small></strong>${o.status}${root ? (o.status === "Iniciado" ? ["Pagado", "Cancelado"] : o.status === "Pagado" ? ["Entregado"] : []).map((v) => `<button class="pill" onclick="order('${o.id}','${v}')">${v}</button>`).join("") : ""}</div>`).join("")}`;
}
function review(j) {
  const w = panelData.works[j];
  popup(
    `<h2>${esc(w.title)}</h2>${money(w)} · ${esc(w.kind)}<img style="max-width:180px" src="${w.cover}"><p>${esc(w.summary)}</p><div style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(w.content)}</div><form data-path="review/${w.id}"><input type="hidden" name="updated" value="${w.updated}"><label>Puntuación editorial<input name="score" type="number" step="0.1" min="1" max="5" value="${w.score ?? ""}"></label><label>Destacar en inicio<input type="checkbox" name="featured" ${w.featured ? "checked" : ""}></label><button class="btn" value="PUBLISHED">Publicar</button><button class="pill" value="DRAFT">Devolver a borrador</button><button value="HIDDEN">Ocultar</button></form>`,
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
      '<button class="btn">Crear cuenta</button></form>',
  );
}
async function order(id, status) {
  if (confirm("¿Marcar como " + status + "?")) {
    await api("order/" + id, { status });
    render();
  }
}
async function logout() {
  await api("logout", {});
  location.replace("/");
}
document.onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target,
    path = f.dataset.path,
    d = new FormData(f),
    a = e.submitter.value;
  let body = Object.fromEntries(d);
  if (["works", "profile"].includes(path)) {
    d.set("action", a);
    body = d;
  }
  if (path.startsWith("review/"))
    body = {
      updated: body.updated,
      score: body.score ? Number(body.score) : null,
      featured: !!body.featured,
      state: a,
    };
  e.submitter.disabled = true;
  try {
    await api(path, body);
    if (path === "password") return location.replace("/");
    dlg.close();
    await load();
    go("panel");
    if (path === "users") popup("Cuenta creada.");
  } catch (err) {
    let msg =
      f.querySelector("output") ||
      f.appendChild(document.createElement("output"));
    msg.textContent = err.message;
  } finally {
    e.submitter.disabled = false;
  }
};
async function render() {
  const frame = ++version,
    [r, id] = (
      location.hash.slice(1) ||
      (location.pathname.startsWith("/obra/") ? "ficha" : "inicio")
    ).split("/");
  const w = works.find((x) => url(x) === location.pathname);
  nav.innerHTML = Object.entries({
    inicio: "Inicio",
    catalogo: "Catálogo",
    revista: "Revista",
    autores: "Autores",
    editorial: "Editorial",
    publicar: "Publica con nosotros",
    herramientas: "Herramientas",
  })
    .map(([k, v]) => `<a href="#${k}" class="${r === k ? "on" : ""}">${v}</a>`)
    .join("");
  let inner = "",
    full = "";
  document.title =
    (w && ["ficha", "leer"].includes(r) ? w.title : "Editorial independiente") +
    " · No Para Todos";
  switch (r) {
    case "catalogo":
    case "buscar":
      inner =
        '<h1>Catálogo</h1><div class="row"><input id="q" placeholder="Buscar título o autor" oninput="filter()"><select id="genre" onchange="filter()"><option value="">Todos los géneros</option>' +
        [...new Set(works.map((w) => w.genre))]
          .map((x) => "<option>" + esc(x) + "</option>")
          .join("") +
        '</select></div><div id="results">' +
        cards(works) +
        "</div>";
      break;
    case "revista":
      full =
        '<section class="dark"><h1>Revista abierta</h1>Columnas, ensayos y panfletos de libre descarga<div class="stories">' +
        mag().map(tile).join("") +
        "</div></section>";
      break;
    case "guardados":
      inner =
        "<h1>Guardados</h1>" +
        cards(works.filter((w) => localStorage.getItem("fav" + w.id)));
      break;
    case "autores":
      inner =
        "<h1>Autores</h1>" +
        [...new Map(works.map((w) => [w.authorId, w.author])).values()]
          .map((a) => '<div class="item">' + author(a) + "</div>")
          .join("");
      break;
    case "autor": {
      let list = works.filter((w) => w.authorId === id);
      inner = list.length
        ? author(list[0].author) +
          "<p>" +
          esc(list[0].author.bio) +
          "</p>" +
          cards(list)
        : "Autor no disponible";
      break;
    }
    case "editorial":
      full = about();
      break;
    case "publicar":
      inner =
        '<h1>Publica con nosotros</h1><p>La publicación es gratuita. Solicita tu cuenta al equipo editorial. Con tu acceso podrás enviar libros, columnas, panfletos y otros textos para revisión.</p><button class="btn" onclick="access()">Acceder</button>' +
        (contact
          ? '<p><a class="pill" href="https://wa.me/' +
            contact +
            '?text=Hola%2C%20quisiera%20publicar%20mi%20obra">Solicitar cuenta por WhatsApp ↗</a></p>'
          : "");
      break;
    case "herramientas":
      inner =
        '<h1>Herramientas</h1><div class="split"><section class="section"><h2>Escribiendo</h2><p>Organiza tus ideas, personajes y capítulos. Prepara tu manuscrito para publicarlo.</p></section><section class="section"><h2>Lee.pe</h2><p>Organiza tu biblioteca digital y disfruta tus libros en PDF y EPUB.</p></section></div>';
      break;
    case "panel":
    case "editar":
      if (!user) {
        access();
        inner = "Acceso reservado";
      } else if (r === "panel") inner = await panel();
      else {
        panelData = await api("panel");
        inner = editor(panelData.works.find((x) => x.id === id));
      }
      break;
    case "ficha":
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
  main.innerHTML = full || '<section class="wrap">' + inner + "</section>";
  setup();
  landscape();
  if (r === "buscar") $("#q").focus();
}
window.onhashchange = () => {
  dlg.close();
  step = 0;
  render();
  scrollTo(0, 0);
};
document.addEventListener("click", (e) => {
  if (e.target.closest("dialog a")) dlg.close();
});
load().then(render);
