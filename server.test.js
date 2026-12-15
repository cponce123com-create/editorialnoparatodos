import { cleanExpiredSessions } from "./sessions.js";
import { totpCode } from "./totp.js";
import { unzipSync, strFromU8 } from "fflate";
import { releaseDue } from "./publishing.js";
import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { app, db, init } from "./server.js";
import { randomUUID } from "node:crypto";
const env = process.env;
test("editorial con PostgreSQL desechable", async (t) => {
  assert.equal(
    env.TEST_DATABASE,
    "yes",
    "Usa TEST_DATABASE=yes solo en una base de pruebas vacía",
  );
  assert.equal(await db.user.count(), 0);
  t.after(() => db.$disconnect());
  env.SUPERADMIN_EMAIL = "editor@example.test";
  env.SUPERADMIN_PASSWORD = randomUUID();
  env.SEED_DEMO = "true";
  env.TOTP_ENCRYPTION_KEY = "a".repeat(64);
  env.VISITOR_SECRET = "secreto-exclusivo-de-pruebas-1234567890";
  env.WHATSAPP_NUMBER = "51999999999";
  await init();
  await init();
  const root = request.agent(app),
    writer = request.agent(app),
    guest = request.agent(app);
  const post = (actor, path, data) =>
    actor
      .post("/api/" + path)
      .set("X-Editorial", "1")
      .send(data);
  let writerCode;
  async function enroll(agent, current) {
    await agent.get("/api/panel").expect(403);
    const setup = await post(agent, "mfa-start", { current }).expect(200);
    assert.match(setup.headers["cache-control"], /no-store/);
    assert.match(setup.body.qr, /^data:image\/png;base64,iVBOR/);
    const uri = new URL(setup.body.uri);
    assert.equal(uri.protocol, "otpauth:");
    assert.equal(uri.hostname, "totp");
    assert.equal(uri.searchParams.get("secret"), setup.body.secret);
    const confirmed = await post(agent, "mfa-confirm", {
      code: totpCode(setup.body.secret),
    }).expect(200);
    return confirmed.body.codes[0];
  }
  const user = {
    email: "author@example.test",
    name: "Autor",
    password: randomUUID(),
  };
  await t.test(
    "Solo DEBUG_IP=true registra la IP y la cadena de proxies",
    async () => {
      const previous = env.DEBUG_IP,
        log = console.info,
        entries = [];
      try {
        console.info = (value) => entries.push(value);
        delete env.DEBUG_IP;
        await guest.get("/healthz").expect(200);
        assert.equal(entries.length, 0);
        env.DEBUG_IP = "true";
        await guest
          .get("/healthz")
          .set("X-Forwarded-For", "192.0.2.1, 192.0.2.2")
          .expect(200);
        assert.deepEqual(JSON.parse(entries[0]), {
          ip: "192.0.2.2",
          forwardedFor: "192.0.2.1, 192.0.2.2",
        });
      } finally {
        console.info = log;
        if (previous === undefined) delete env.DEBUG_IP;
        else env.DEBUG_IP = previous;
      }
    },
  );
  await t.test(
    "La caché pública conserva ETag y descarta entradas tras editar",
    async () => {
      const w = await db.work.findUnique({ where: { id: "demo0" } });
      for (const path of [
        "/",
        "/blog",
        "/catalogo",
        "/autores",
        "/autor/" + w.authorId,
        "/obra/demo0",
        "/feed.xml",
        "/sitemap.xml",
      ]) {
        const first = await guest
          .get(path)
          .expect(200)
          .expect("Cache-Control", "public, max-age=0, s-maxage=60");
        await guest
          .get(path)
          .set("If-None-Match", first.headers.etag)
          .expect(304);
      }
      try {
        await db.work.update({
          where: { id: w.id },
          data: { title: "Texto cambiado en caché > 'x'" },
        });
        assert(
          (await guest.get("/obra/demo0")).text.includes(
            "Texto cambiado en caché &gt; &#39;x&#39;",
          ),
        );
      } finally {
        await db.work.update({
          where: { id: w.id },
          data: { title: w.title, updated: w.updated },
        });
      }
    },
  );
  await t.test("catálogo y vistas públicas sin credenciales", async () => {
    let { body } = await guest.get("/api/catalog").expect(200);
    assert.equal(body.works.length, 10);
    await guest.get("/api/session").expect(200);
    assert(!JSON.stringify(body).includes("password"));
    assert(!("content" in body.works[0]));
    await guest
      .get("/")
      .expect(200)
      .expect((r) => {
        assert(
          r.headers["content-security-policy"].includes(
            "script-src-attr 'none'",
          ),
        );
        assert(
          !r.headers["content-security-policy"].includes(
            "script-src-attr 'unsafe-inline'",
          ),
        );
      });
    await guest
      .get("/obra/demo6")
      .expect(200)
      .expect(/og:title/);
    await guest.get("/api/pdf/demo6").expect(200).expect("content-type", /pdf/);
    await guest.get("/api/pdf/demo0").expect(403);
  });
  await t.test(
    "Lee.pe recibe EPUB íntegro solo de obras gratuitas publicadas",
    async () => {
      await guest.get("/api/epub/demo0").expect(403);
      await guest.get("/api/epub/ausente").expect(404);
      const file = await guest
        .get("/api/epub/demo6")
        .buffer(true)
        .parse((s, done) => {
          const chunks = [];
          s.on("data", (x) => chunks.push(x));
          s.on("end", () => done(null, Buffer.concat(chunks)));
        })
        .expect(200)
        .expect("content-type", /epub/);
      const zip = unzipSync(file.body);
      assert.equal(strFromU8(zip.mimetype), "application/epub+zip");
      assert.match(strFromU8(zip["book.opf"]), /Una banca/);
      assert(
        Object.keys(zip)
          .filter((p) => p.endsWith(".xhtml"))
          .some((p) => strFromU8(zip[p]).includes("municipalidad")),
      );
    },
  );
  await t.test(
    "Páginas públicas navegables y datos estructurados sin JavaScript",
    async () => {
      const work = await db.work.findUnique({ where: { id: "demo6" } });
      const book = await db.work.findUnique({ where: { id: "demo0" } });
      for (const [route, type] of [
        ["/", "WebSite"],
        ["/catalogo", "CollectionPage"],
        ["/revista", "CollectionPage"],
        ["/blog", "CollectionPage"],
        ["/autor/" + work.authorId, "ProfilePage"],
        ["/obra/demo0", "Book"],
        ["/obra/demo6", "Article"],
      ]) {
        const { text } = await guest.get(route).redirects(1).expect(200);
        const schema = JSON.parse(
          text.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1],
        );
        assert.equal(schema["@type"], type);
        assert(schema.url.endsWith(route === "/revista" ? "/blog" : route));
        if (route.startsWith("/obra/")) {
          assert(text.includes('property="og:image:alt"'));
          assert(text.includes('name="twitter:image:alt"'));
        }
        assert(!text.includes("Cargando la editorial"));
        assert(text.includes('name="twitter:card"'));
        assert(text.includes('name="twitter:description"'));
        if (type === "Book") assert.equal(schema.offers.priceCurrency, "PEN");
        else if (route === "/catalogo") {
          assert(text.includes(book.title));
          assert(!text.includes(work.title));
        } else assert(text.includes(work.title));
      }
      await guest.get("/catalogo/").expect(301);
      await guest
        .get("/sitemap.xml")
        .expect(/<lastmod>/)
        .expect(/\/catalogo</);
      await guest
        .get("/feed.xml")
        .expect(200)
        .expect("Content-Type", /rss/)
        .expect(/demo6/)
        .expect((r) =>
          assert(
            r.text.includes(work.summary) &&
              !r.text.includes(work.content.slice(-70)),
          ),
        );
    },
  );
  await t.test(
    "API privada, orígenes, límites de entrada y caché estática",
    async () => {
      await guest
        .get("/api/session")
        .expect("Cache-Control", /no-store/)
        .expect("X-Robots-Tag", /noindex/);
      await guest.get("/0.webp").redirects(1).expect(200);
      await guest.get("/lora.woff2").redirects(1).expect(200);
      await post(guest, "login", {})
        .set("Sec-Fetch-Site", "cross-site")
        .expect(403);
      await post(guest, "login", []).expect(400);
      await post(guest, "login", { data: "x".repeat(420000) }).expect(413);
    },
  );
  await t.test(
    "El catálogo sin página devuelve como máximo mil obras",
    async () => {
      const demo = await db.work.findUnique({ where: { id: "demo0" } });
      await db.work.createMany({
        data: Array.from({ length: 1001 }, (_, i) => ({
          ...demo,
          id: "tope-" + i,
          ...(i === 0
            ? { title: "Archivo único", featured: false, created: new Date(0) }
            : {}),
          content: "Texto",
        })),
      });
      try {
        const { body } = await guest.get("/api/catalog").expect(200);
        assert.equal(body.works.length, 1000);
        assert(!body.pagination);
        assert(!body.works.some((w) => w.id === "tope-0"));
        const direct = await guest.get("/api/catalog?obra=tope-0").expect(200);
        assert(direct.body.works.some((w) => w.id === "tope-0"));
        assert(direct.body.works.every((w) => !("content" in w)));
        const profile = "/api/catalog?autor=" + demo.authorId + "&pagina=";
        const last = await guest.get(profile + "84").expect(200);
        assert(last.body.works.some((w) => w.id === "tope-0"));
        const match = await guest
          .get(profile + "1&q=archivo%20unico&kind=books")
          .expect(200);
        assert.deepEqual(
          match.body.works.map((w) => w.id),
          ["tope-0"],
        );
        await guest.get(profile + "1&sort=inventado").expect(400);
        await guest.get("/api/catalog?obra=demo0&obra=demo1").expect(400);
        await guest
          .get("/autor/" + demo.authorId + "?pagina=2")
          .expect(200)
          .expect(/rel="prev"/);
        assert(
          (await guest.get("/api/catalog?pagina=1")).body.pagination.total >
            1000,
        );
      } finally {
        await db.work.deleteMany({ where: { id: { startsWith: "tope-" } } });
      }
    },
  );
  await t.test(
    "El inicio y el blog cargan selecciones acotadas y buscan fuera de la primera página",
    async () => {
      const demo = await db.work.findUnique({ where: { id: "demo6" } });
      const rows = Array.from({ length: 30 }, (_, i) => ({
        ...demo,
        id: "blog-prueba-" + i,
        title: "Estampa de prueba " + i,
        featured: false,
        created: new Date(i * 1000),
      }));
      await db.work.createMany({ data: rows });
      try {
        const home = await guest.get("/api/catalog?ambito=inicio").expect(200);
        assert(home.body.works.length <= 25);
        const blog = async (page) =>
          (
            await guest
              .get("/api/catalog?ambito=blog&pagina=" + page)
              .expect(200)
          ).body;
        await db.work.update({
          where: { id: rows[0].id },
          data: {
            articleHtml:
              '<section data-block="book"><a href="/obra/demo0">Libro</a></section>',
          },
        });
        const linked = await guest.get("/api/read/" + rows[0].id).expect(200);
        assert.equal(linked.body.linkedBooks[0].id, "demo0");
        assert(!("content" in linked.body.linkedBooks[0]));
        const first = await blog(1),
          second = await blog(2);
        assert(first.works.length <= 21);
        assert.equal(first.feed.ids.length, 12);
        assert.equal(new Set([...first.feed.ids, ...second.feed.ids]).size, 24);
        assert(!first.feed.ids.includes(rows[0].id));
        assert(
          first.works.every((w) => w.kind !== "Libro" && !("content" in w)),
        );
        for (const stream of [
          "Populares",
          "Para ti",
          "Guardados",
          "Recientes",
          "Siguiendo",
        ]) {
          const result = await post(guest, "blog-filter", {
            stream,
            q: rows[0].title,
            follow: [demo.authorId],
            fav: [rows[0].id],
            read: [rows[1].id],
          })
            .expect("Cache-Control", /no-store/)
            .expect(200);
          assert.deepEqual(result.body.feed.ids, [rows[0].id]);
          assert.equal(result.body.works[0].id, rows[0].id);
        }
        await post(guest, "blog-filter", { stream: "otro" }).expect(400);
        await guest
          .get("/api/catalog?ambito=blog&autor=abc&pagina=1")
          .expect(400);
      } finally {
        await db.work.deleteMany({
          where: { id: { startsWith: "blog-prueba-" } },
        });
      }
    },
  );
  await t.test(
    "Catálogo paginado estable, sin repetir ni descargar manuscritos",
    async () => {
      await guest.get("/api/catalog?pagina=0").expect(400);
      const demo = await db.work.findUnique({ where: { id: "demo0" } });
      const extra = Array.from({ length: 8 }, (_, i) => ({
        ...demo,
        id: "pagina-" + i,
        title: "Prueba " + i,
        genre: "Prueba",
      }));
      await db.work.createMany({ data: extra });
      try {
        const first = (await guest.get("/api/catalog?pagina=1").expect(200))
          .body;
        const second = (await guest.get("/api/catalog?pagina=2").expect(200))
          .body;
        assert.equal(first.works.length, 12);
        assert.equal(second.works.length, 2);
        const found = (
          await post(guest, "discover", { page: 2, sort: "recent" }).expect(200)
        ).body;
        assert.equal(found.total, 14);
        assert.deepEqual(
          found.works.map((w) => w.id),
          second.works.map((w) => w.id),
        );
        assert.equal(second.pagination.total, 14);
        assert(second.pagination.genres.includes("Prueba"));
        const all = [...first.works, ...second.works];
        assert.equal(new Set(all.map((w) => w.id)).size, 14);
        assert(all.every((w) => w.kind === "Libro" && !("content" in w)));
        const html = (await guest.get("/catalogo?pagina=2").expect(200)).text;
        for (const w of second.works) assert(html.includes("/obra/" + w.id));
      } finally {
        await db.work.deleteMany({
          where: { id: { in: extra.map((w) => w.id) } },
        });
      }
    },
  );
  await t.test(
    "Descubrimiento paginado, filtros y coincidencias aproximadas",
    async () => {
      const find = async (body) =>
        (await post(guest, "discover", body).expect(200)).body;
      const first = await find({ q: "Herbaroi" });
      assert.equal(first.works[0].id, "demo1");
      assert(first.works[0].near);
      assert((await find({ q: "Rios" })).works.some((x) => x.id === "demo0"));
      assert.equal((await find({ q: "Rios", mode: "free" })).total, 0);
      const articles = await find({ q: "municipalidad", books: false });
      assert(
        articles.works.some(
          (x) => x.id === "demo6" && x.snippet.includes("municipalidad"),
        ),
      );
      assert(
        !(await find({ q: "maleta azul" })).works.some((x) => x.id === "demo0"),
      );
      assert.equal(
        (await find({ mode: "unknown", seen: ["demo0"] })).works.some(
          (x) => x.id === "demo0",
        ),
        false,
      );
      assert.equal((await find({ random: true })).works.length, 1);
      const sorted = await find({ sort: "price" });
      assert(sorted.works.every((w, i, a) => !i || a[i - 1].cents <= w.cents));
      await post(guest, "discover", { sort: "otro" }).expect(400);
      await post(guest, "discover", { page: 0 }).expect(400);
    },
  );
  await t.test("sesiones, permisos y origen", async () => {
    await guest.get("/api/panel").expect(401);
    await post(root, "login", {
      email: env.SUPERADMIN_EMAIL,
      password: env.SUPERADMIN_PASSWORD,
    }).expect(200);
    await root.get("/api/panel").expect(403);
    const { body: setup } = await post(root, "mfa-start", {
      current: env.SUPERADMIN_PASSWORD,
    }).expect(200);
    const configured = await post(root, "mfa-confirm", {
      code: totpCode(setup.secret),
    }).expect(200);
    assert.equal(configured.body.codes.length, 8);
    await post(root, "users", user)
      .set("Origin", "https://example.invalid")
      .expect(403);
    await post(root, "users", user).expect(200);
    await post(writer, "login", user).expect(200);
    writerCode = await enroll(writer, user.password);
    await post(writer, "users", user).expect(403);
    await post(writer, "review/demo1", {}).expect(403);
  });
  await t.test(
    "El bloqueo se comparte entre IP y crece después del quinto fallo",
    async () => {
      const agent = request.agent(app);
      const attempt = (password, n) =>
        post(agent, "login", { email: user.email, password }).set(
          "X-Forwarded-For",
          "203.0.113." + n,
        );
      const where = { userId: (await writer.get("/api/session")).body.user.id };
      const read = () => db.loginThrottle.findUnique({ where });
      for (let n = 1; n <= 5; n++)
        await attempt("incorrecta", n).expect(401, {
          error: "Credenciales incorrectas",
        });
      assert((await read()).blockedUntil > Date.now());
      await attempt(user.password, 6).expect(401, {
        error: "Credenciales incorrectas",
      });
      const expire = () =>
        db.loginThrottle.update({ where, data: { blockedUntil: new Date(0) } });
      await expire();
      await attempt("incorrecta", 7).expect(401);
      assert((await read()).blockedUntil > Date.now() + 50000);
      await expire();
      await attempt(user.password, 8).expect(200);
      assert.equal((await read()).failures, 0);
      await agent.get("/api/panel").expect(403);
    },
  );
  await t.test("Panel ligero y carga individual según permisos", async () => {
    const panel = (await root.get("/api/panel?area=editorial").expect(200))
      .body;
    assert(
      panel.works.length &&
        panel.works.every((w) => !("content" in w) && !("articleHtml" in w)),
    );
    const path = "/api/panel-editor?obra=demo0";
    await guest.get(path).expect(401);
    await writer.get(path).expect(404);
    const detail = (await root.get(path).expect(200)).body;
    assert.equal(detail.works.length, 1);
    assert(detail.works[0].content);
  });
  await t.test(
    "Anotación privada por cuenta y borrado individual",
    async () => {
      const userId = (await writer.get("/api/library")).body.userId;
      const library = (await writer.get("/api/library")).body;
      const conditional = "/api/library?revision=" + library.revision;
      assert.deepEqual((await writer.get(conditional)).body, {
        userId,
        unchanged: true,
      });
      assert(!(await root.get(conditional)).body.unchanged);
      const entry = { userId, quote: "mi barrio", note: "Nota solo mía" };
      await post(guest, "annotation/demo6", entry).expect(401);
      await post(root, "annotation/demo6", entry).expect(409);
      await post(writer, "annotation/demo6", entry).expect(200);
      const changed = (await writer.get(conditional)).body;
      assert.notEqual(changed.revision, library.revision);
      assert(changed.items.length);
      await post(writer, "annotation/demo6", {
        ...entry,
        note: "Nota corregida",
      }).expect(200);
      assert.equal(
        (await writer.get("/api/library")).body.items.filter(
          (x) => x.kind === "annotation",
        ).length,
        1,
      );
      assert(!(await root.get("/api/library")).text.includes("Nota corregida"));
      assert(
        !(await guest.get("/api/read/demo6")).text.includes("Nota corregida"),
      );
      await post(writer, "annotation/demo6", { ...entry, remove: true }).expect(
        200,
      );
      assert(
        !(await writer.get("/api/library")).text.includes("Nota corregida"),
      );
    },
  );
  await t.test("Clubes con afiliación, moderación y retirada", async () => {
    const data = {
      kind: "Club",
      title: "Voces del barrio",
      intro: "Conversación pública",
      works: ["demo6"],
      live: false,
    };
    await post(writer, "folios", data).expect(403);
    const { id } = (await post(root, "folios", data).expect(200)).body;
    const path = "club/" + id,
      userId = (await writer.get("/api/library")).body.userId;
    await guest.get("/api/" + path).expect(404);
    await post(writer, path, { userId, join: true }).expect(404);
    await post(root, "folios", { ...data, id, revision: 1, live: true }).expect(
      200,
    );
    await post(root, "folios", { ...data, id, revision: 1 }).expect(409);
    const msg = { userId, body: "Un pasaje que me gusta" };
    await post(writer, path, msg).expect(403);
    await post(writer, path, { userId, join: true }).expect(200);
    await post(writer, path, msg).expect(200);
    assert.deepEqual((await guest.get("/api/" + path)).body, []);
    const moderation =
      "club-post/" + (await root.get("/api/" + path)).body[0].id;
    await post(writer, moderation, { action: "approve" }).expect(403);
    await post(root, moderation, { action: "approve" }).expect(200);
    assert.equal((await guest.get("/api/" + path)).body[0].body, msg.body);
    await post(root, moderation, { action: "remove" }).expect(200);
    assert.deepEqual((await guest.get("/api/" + path)).body, []);
    await post(writer, path, { userId, join: false }).expect(200);
    await post(writer, path, msg).expect(403);
    await post(root, "folios", { ...data, id, revision: 2 }).expect(200);
    assert(!(await guest.get("/api/folios")).text.includes(data.title));
  });
  await t.test(
    "Especial colectivo conserva orden y rechaza obras ausentes",
    async () => {
      const f = {
        title: "Encuentro",
        intro: "Dos voces",
        live: true,
        kind: "Especial",
        works: ["demo7", "demo6"],
      };
      await post(root, "folios", { ...f, works: ["ausente"] }).expect(400);
      await post(root, "folios", f).expect(200);
      assert.deepEqual((await guest.get("/api/folios")).body[0].works, f.works);
    },
  );
  await t.test("La PWA solo descarga texto público gratuito", async () => {
    await guest.get("/api/offline/demo0").expect(404);
    const { body } = await guest.get("/api/offline/demo6").expect(200);
    assert.deepEqual(Object.keys(body).sort(), [
      "author",
      "content",
      "id",
      "title",
      "updated",
    ]);
    assert.match(body.content, /municipalidad/);
    const manifest = JSON.parse(
      (await guest.get("/manifest.webmanifest").expect(200)).text,
    );
    assert(manifest.icons.every((icon) => icon.purpose === "maskable"));
    assert(
      (await guest.get("/")).text.includes(
        `name="theme-color" content="${manifest.theme_color}"`,
      ),
    );
    for (const route of [
      "/cuervo.webp",
      "/editorial.webp",
      "/app-192.png",
      "/app-512.png",
      "/manifest.webmanifest",
      "/sw.js",
      "/offline.html",
    ])
      await guest.get(route).redirects(1).expect(200);
  });
  await t.test("revisión, borradores y versión obsoleta", async () => {
    let data = {
      kind: "Opinión",
      price: "0",
      title: "Una columna",
      summary: "Resumen",
      content: "Contenido",
      genre: "Actualidad",
    };
    await post(writer, "works", data).expect(200);
    let w = (await writer.get("/api/panel")).body.works[0];
    await guest.get("/api/read/" + w.id).expect(404);
    await post(root, "works", { ...data, id: w.id, updated: w.updated }).expect(
      409,
    );
    let send = { ...data, id: w.id, updated: w.updated, action: "review" };
    await post(writer, "works", send).expect(200);
    await post(writer, "works", send).expect(409);
    w = (await writer.get("/api/panel")).body.works[0];
    await post(root, "review/" + w.id, {
      updated: w.updated,
      state: "PUBLISHED",
      score: 4.5,
      featured: true,
    }).expect(200);
    await guest.get("/api/read/" + w.id).expect(200);
  });
  await t.test(
    "Autoguardado privado y resolución de escrituras simultáneas",
    async () => {
      const data = {
        kind: "Opinión",
        price: "0",
        action: "auto",
        title: "En construcción",
        newKey: "draft" + randomUUID().replaceAll("-", ""),
      };
      const { body: d } = await post(writer, "works", data).expect(200);
      assert.equal(d.id, data.newKey);
      await post(writer, "works", data).expect(409);
      await guest.get("/api/read/" + d.id).expect(404);
      await post(root, "review/" + d.id, {
        updated: d.updated,
        state: "PUBLISHED",
        score: null,
      }).expect(400);
      const update = { ...data, id: d.id, updated: d.updated };
      await post(root, "works", update).expect(409);
      const results = await Promise.all(
        ["uno", "dos"].map((content) =>
          post(writer, "works", { ...update, content }),
        ),
      );
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      const saved = await db.work.findUnique({ where: { id: d.id } });
      assert.equal(saved.content, results[0].status === 200 ? "uno" : "dos");
      assert.equal(saved.state, "DRAFT");
      assert(saved.updated > new Date(d.updated));
    },
  );
  await t.test("Perfil público, enlace seguro y mapa de autores", async () => {
    const data = {
      name: user.name,
      bio: "Ensayos del sur",
      city: "Arequipa",
      website: "https://example.org",
    };
    await post(writer, "profile", {
      ...data,
      website: "javascript:alert(1)",
    }).expect(400);
    await post(writer, "profile", data).expect(200);
    const { id } = await db.user.findUnique({ where: { email: user.email } });
    await guest
      .get("/autor/" + id)
      .expect(200)
      .expect(/Ensayos del sur/);
    await guest.get("/autor/desconocido").expect(404);
    await guest
      .get("/sitemap.xml")
      .expect(200)
      .expect(new RegExp("/autor/" + id));
    const author = (await guest.get("/api/catalog")).body.works.find(
      (w) => w.authorId === id,
    ).author;
    assert.equal(author.city, data.city);
    assert.equal(author.website, data.website);
    assert(!author.email);
  });
  await t.test(
    "Bloques multimedia sin marcos ni enlaces ejecutables",
    async () => {
      const { cleanArticle, plainArticle } = await import("./article.js");
      const html = cleanArticle(
        '<section data-block="book"><a href="/obra/demo0">Libro</a></section><section data-block="video"><a href="https://youtu.be/12345678901">Video</a></section><section data-block="script"><a href="javascript:alert()">X</a><iframe src="https://example.org"></iframe></section>',
      );
      assert.match(html, /data-block="book"/);
      assert.match(html, /href="\/obra\/demo0"/);
      assert.match(html, /data-block="video"/);
      assert.doesNotMatch(html, /script|iframe/);
      assert.match(plainArticle(html), /Libro\n\nVideo/);
    },
  );
  await t.test("Moderación previa y aplauso único por navegador", async () => {
    await post(guest, "comments/demo6", {
      name: "Lector",
      email: "lector@example.test",
      body: "Mi opinión",
    }).expect(200);
    const c = await db.response.findFirst();
    assert.equal((await guest.get("/api/read/demo6")).body.responses.length, 0);
    await post(writer, "moderate/" + c.id, { action: "approve" }).expect(403);
    await post(root, "moderate/" + c.id, { action: "approve" }).expect(200);
    assert.equal((await guest.get("/api/read/demo6")).body.responses.length, 1);
    for (const on of [true, true, false])
      assert.equal(
        (await post(guest, "applause/demo6", { on }).expect(200)).body.total,
        Number(on),
      );
    await post(root, "moderate/" + c.id, { action: "remove" }).expect(200);
    await Promise.all(
      [1, 2].map(() => post(guest, "visit/demo6", {}).expect(200)),
    );
    await post(request.agent(app), "visit/demo6", {}).expect(400);
    assert(
      (await root.get("/api/panel")).body.stats.some(
        (x) => x.workId === "demo6" && x._sum.reads === 1,
      ),
    );
    assert(
      !(await writer.get("/api/panel")).body.stats.some(
        (x) => x.workId === "demo6",
      ),
    );
  });
  await t.test("Revista, SEO y módulos locales de lectura", async () => {
    await guest.get("/revista").expect(301).expect("Location", "/blog");
    await guest
      .get("/revista?pagina=2")
      .expect(301)
      .expect("Location", "/blog?pagina=2");
    await guest
      .get("/sitemap.xml")
      .expect(200)
      .expect(/obra\/demo6/);
    for (const name of ["pdf.mjs", "pdf.worker.mjs", "zip.mjs"])
      await guest
        .get("/vendor/" + name)
        .redirects(1)
        .expect(200);
  });
  const a = request.agent(app),
    b = request.agent(app),
    other = request.agent(app);
  const creds = {
    email: "reader@example.test",
    password: randomUUID(),
    name: "Lector",
  };
  let backup, userId;
  const sentCodes = new Map();
  await t.test("Registro opcional y permisos de lector", async () => {
    env.BREVO_API_KEY = "clave-de-prueba";
    env.MAIL_FROM = "noreply@example.test";
    app.locals.sendVerification = async (address, subject, text) =>
      sentCodes.set(address, text.match(/[a-f0-9]{64}/)[0]);
    const res = await post(a, "register", {
      ...creds,
      role: "SUPERADMIN",
    }).expect(200);
    await a.get("/api/library").expect(401);
    assert(!(await db.user.count({ where: { email: creds.email } })));
    const verified = await post(a, "verify-reader", {
      email: creds.email,
      code: sentCodes.get(creds.email),
    }).expect(200);
    backup = verified.body.backup;
    const session = (await a.get("/api/session")).body.user;
    userId = session.id;
    assert.equal(session.role, "READER");
    assert(!("backup" in session));
    await a.get("/api/panel").expect(403);
    for (const path of ["works", "profile", "users", "review/demo1"])
      await post(a, path, {}).expect(403);
    await guest.get("/api/library").expect(401);
    await post(other, "register", {
      ...creds,
      email: "another@example.test",
    }).expect(200);
    await post(other, "verify-reader", {
      email: "another@example.test",
      code: sentCodes.get("another@example.test"),
    }).expect(200);
    const repeated = await post(guest, "register", creds).expect(200);
    assert.deepEqual(repeated.body, res.body);
    await post(guest, "verify-reader", {
      email: creds.email,
      code: sentCodes.get(creds.email),
    }).expect(400);
    delete env.BREVO_API_KEY;
    delete env.MAIL_FROM;
    await post(b, "login", creds).expect(200);
  });
  await t.test(
    "Biblioteca compartida entre dispositivos y aislada entre cuentas",
    async () => {
      const send = (actor, kind, target, value = "", on = true) =>
        post(actor, "library", { kind, target, value, on, userId });
      const target = (await db.work.findUnique({ where: { id: "demo6" } }))
        .authorId;
      await send(a, "follow", target).expect(200);
      await Promise.all([
        send(a, "fav", "demo2").expect(200),
        send(b, "notes", "demo6", "Una frase").expect(200),
      ]);
      await send(b, "notes", "demo6", "Una frase").expect(200);
      await send(a, "progress", "demo6", "0:42").expect(200);
      await post(b, "library", {
        userId,
        kind: "progress",
        on: true,
        target: "demo6",
        value: "0:0",
        initial: true,
      }).expect(200);
      assert.equal(
        (await a.get("/api/library")).body.items.find(
          (x) => x.kind === "progress",
        ).value,
        "0:42",
      );
      for (const kind of ["progress", "follow"]) {
        const path = "/api/reading-list?kind=" + kind;
        await guest.get(path).expect(401);
        const { body } = await b
          .get(path)
          .expect(200)
          .expect("Cache-Control", /no-store/);
        assert.equal(body.userId, userId);
        assert(body.entries.some((x) => x.id === "demo6"));
        assert(body.entries.every((x) => !("content" in x) && !("email" in x)));
        assert.equal((await other.get(path)).body.total, 0);
        await b.get(path + "&pagina=0").expect(400);
      }
      await send(b, "topic", "Opinión").expect(200);
      await send(other, "fav", "demo0").expect(409);
      assert.equal((await other.get("/api/library")).body.items.length, 0);
      assert.equal((await b.get("/api/library")).body.items.length, 5);
      await send(b, "fav", "demo2", "", false).expect(200);
      assert.equal((await a.get("/api/library")).body.items.length, 4);
      await send(b, "progress", "demo6", "not valid").expect(400);
    },
  );
  await t.test(
    "Avisos por autor y moderación, pausa y lectura en otra sesión",
    async () => {
      const publish = async (state) => {
        let w = await db.work.findUnique({ where: { id: "demo6" } });
        await post(root, "review/demo6", {
          state,
          updated: w.updated,
          score: null,
          featured: false,
        }).expect(200);
      };
      await publish("HIDDEN");
      assert.equal(
        (await a.get("/api/reading-list?kind=progress")).body.total,
        0,
      );
      await publish("PUBLISHED");
      await publish("PUBLISHED");
      assert.equal((await b.get("/api/library")).body.alerts.length, 1);
      assert.equal((await other.get("/api/library")).body.alerts.length, 0);
      await post(a, "comments/demo6", {
        name: "Lector",
        body: "Mi respuesta pública",
      }).expect(200);
      const c = await db.response.findFirstOrThrow({
        where: { readerId: userId },
      });
      await post(root, "moderate/" + c.id, { action: "approve" }).expect(200);
      assert(
        !("readerId" in (await guest.get("/api/read/demo6")).body.responses[0]),
      );
      await post(b, "alerts", {}).expect(200);
      assert((await a.get("/api/library")).body.alerts.every((x) => x.seen));
      await post(a, "alerts", { notify: false }).expect(200);
      await publish("HIDDEN");
      await publish("PUBLISHED");
      assert.equal((await b.get("/api/library")).body.alerts.length, 2);
    },
  );
  const baseWork = {
    kind: "Opinión",
    title: "Crónicas del río",
    content: "La orilla",
    price: "0",
    genre: "Crónica",
    summary: "Una tarde",
  };
  await t.test(
    "Historial privado, restauración con versión y revocación de enlace",
    async () => {
      const { body: d } = await post(writer, "works", baseWork).expect(200);
      const path = "history/" + d.id;
      await guest.get("/api/" + path).expect(401);
      await a.get("/api/" + path).expect(403);
      const { body: link } = await post(writer, "preview/" + d.id, {}).expect(
        200,
      );
      const { body: later } = await post(writer, "works", {
        ...baseWork,
        id: d.id,
        updated: d.updated,
        content: "Texto posterior",
      }).expect(200);
      assert.equal(
        (await post(guest, "preview-open", link).expect(200)).body.content,
        baseWork.content,
      );
      await post(writer, "preview/" + d.id, { revoke: true }).expect(200);
      await post(guest, "preview-open", link).expect(404);
      const { versions } = (await writer.get("/api/" + path)).body;
      assert.equal(versions.length, 1);
      const version = versions[0].id;
      const old = await writer.get("/api/" + path + "/" + version).expect(200);
      assert.equal(old.body.content, baseWork.content);
      await post(writer, "restore/" + d.id, {
        version,
        updated: d.updated,
      }).expect(409);
      await post(writer, "restore/" + d.id, {
        version,
        updated: later.updated,
      }).expect(200);
      assert.equal(
        (await db.work.findUnique({ where: { id: d.id } })).content,
        baseWork.content,
      );
      await guest.get("/api/read/" + d.id).expect(404);
    },
  );
  await t.test(
    "Notas de selección privadas y resolución de observaciones",
    async () => {
      const {
        body: { id },
      } = await post(writer, "works", baseWork).expect(200);
      const path = "notes/" + id;
      await post(root, path, { quote: "inexistente", body: "texto" }).expect(
        400,
      );
      await post(root, path, { quote: "orilla", body: "Revisar" }).expect(200);
      await a.get("/api/" + path).expect(403);
      const {
        body: [note],
      } = await writer.get("/api/" + path).expect(200);
      await post(writer, path, { id: note.id, done: true }).expect(200);
      assert.equal((await root.get("/api/" + path)).body[0].done, true);
    },
  );
  await t.test(
    "Serie propia, numeración única, calendario, publicación única y compilación",
    async () => {
      const {
        body: { id: seriesId },
      } = await post(writer, "series", { title: "Cuadernos" }).expect(200);
      const create = {
        ...baseWork,
        seriesId,
        season: "1",
        episode: "1",
        action: "review",
      };
      const { body: draftPart } = await post(writer, "works", {
        ...create,
        episode: "8",
        action: "auto",
      }).expect(200);
      await post(writer, "works", {
        ...baseWork,
        id: draftPart.id,
        updated: draftPart.updated,
        kind: "Libro",
        price: "9",
      }).expect(400);
      await post(root, "works", create).expect(400);
      await post(a, "series", { title: "Otra" }).expect(403);
      const { body: first } = await post(writer, "works", create).expect(200);
      await post(writer, "works", create).expect(422);
      await guest.get("/api/series/" + seriesId).expect(404);
      const publish = { state: "PUBLISHED", score: null };
      await post(root, "review/" + first.id, {
        ...publish,
        updated: first.updated,
      }).expect(200);
      const otherId = (await other.get("/api/library")).body.userId;
      await post(other, "library", {
        kind: "series",
        target: seriesId,
        on: true,
        userId: otherId,
      }).expect(200);
      const { body: next } = await post(writer, "works", {
        ...create,
        episode: "2",
        title: "Segundo",
        content: "Segunda parte",
      }).expect(200);
      await post(root, "review/" + next.id, {
        ...publish,
        updated: next.updated,
        scheduled: "2020-01-01",
      }).expect(400);
      await post(root, "review/" + next.id, {
        ...publish,
        updated: next.updated,
        scheduled: new Date(Date.now() + 600000),
      }).expect(200);
      const list = (await guest.get("/api/series/" + seriesId)).body;
      assert(!("authorId" in list));
      assert.equal(list.upcoming.length, 1);
      const feed = await guest
        .get("/api/catalog?ambito=blog&pagina=1")
        .expect(200);
      assert.equal(
        feed.body.feed.series.find((x) => x.seriesId === seriesId).episodes,
        1,
      );
      const episodes = await guest
        .get("/api/catalog?serie=" + seriesId)
        .expect(200);
      assert.equal(episodes.body.works.length, 1);
      assert(!episodes.text.includes("Segunda parte"));
      assert(!JSON.stringify(list).includes("Segunda parte"));
      await guest.get("/api/read/" + next.id).expect(404);
      await db.work.update({
        where: { id: next.id },
        data: { scheduled: new Date(0) },
      });
      await Promise.all([releaseDue(db), releaseDue(db)]);
      await guest.get("/api/read/" + next.id).expect(200);
      assert.equal(
        await db.alert.count({ where: { workId: next.id, userId: otherId } }),
        1,
      );
      await post(root, "compile/" + seriesId, {}).expect(400);
      const {
        body: { id },
      } = await post(writer, "compile/" + seriesId, {}).expect(200);
      const compiled = await db.work.findUnique({ where: { id } });
      assert.equal(compiled.state, "DRAFT");
      assert.equal(compiled.kind, "Libro");
      assert.match(compiled.content, /orilla[\s\S]*Segunda parte/);
    },
  );
  await t.test(
    "Perfil voluntario, colecciones, retos y recomendaciones con seguimiento",
    async () => {
      const action = (kind, target, value) =>
        post(a, "library", { userId, kind, target, value, on: true });
      await action("status", "demo2", "inválido").expect(400);
      await action("status", "demo2", "Terminado").expect(200);
      await action("collection", "demo2", "Perú").expect(200);
      await action("goal", "2027", "30").expect(200);
      await action("finished", "demo2", "2025").expect(400);
      const items = (await b.get("/api/library")).body.items;
      assert(items.some((x) => x.kind === "finished"));
      const path = "readers/" + userId;
      await guest.get("/api/" + path).expect(404);
      await db.readerItem.create({
        data: {
          userId,
          kind: "collection",
          target: "retirado",
          value: "Colección fuera de catálogo",
        },
      });
      await post(a, "visibility", { visible: true }).expect(200);
      const profile = (await guest.get("/api/" + path)).body;
      assert(!profile.email);
      assert(!profile.items.some((x) => x.target === "retirado"));
      assert(
        profile.items.every((x) =>
          ["status", "collection", "fav"].includes(x.kind),
        ),
      );
      assert(profile.items.some((x) => x.value === "Perú"));
      await post(other, "recommend/" + userId, { workId: "demo1" }).expect(403);
      await post(other, "visibility", { visible: true }).expect(200);
      await action(
        "reader",
        (await other.get("/api/library")).body.userId,
        "",
      ).expect(200);
      await post(other, "recommend/" + userId, { workId: "demo1" }).expect(200);
      await post(a, "visibility", { visible: false }).expect(200);
      await guest.get("/api/" + path).expect(404);
    },
  );
  await t.test(
    "Reseñas, spoilers y respuestas respetan moderación y obra",
    async () => {
      const review = {
        review: true,
        spoiler: true,
        body: "El desenlace",
        email: "resena@example.test",
      };
      await post(guest, "comments/demo1", review)
        .set("X-Forwarded-For", "192.0.2.10")
        .expect(403);
      await post(a, "comments/demo1", review).expect(200);
      const { id } = await db.response.findFirstOrThrow({
        where: { body: review.body },
      });
      const reply = { parentId: id, body: "Opino igual" };
      await post(a, "comments/demo1", reply).expect(400);
      await post(root, "moderate/" + id, { action: "approve" }).expect(200);
      await post(a, "comments/demo2", reply).expect(400);
      await post(a, "comments/demo1", reply).expect(200);
      const { responses } = (await guest.get("/api/read/demo1")).body;
      assert.equal(responses.length, 1);
      assert(responses[0].spoiler && responses[0].review);
      const child = await db.response.findFirst({ where: { parentId: id } });
      await post(root, "moderate/" + child.id, { action: "approve" }).expect(
        200,
      );
      const approved = (await guest.get("/api/read/demo1")).body.responses;
      assert.equal(approved[1].parentId, id);
      assert(!("readerId" in approved[1]));
      await post(root, "moderate/" + id, { action: "remove" }).expect(200);
      assert.equal(await db.response.count({ where: { parentId: id } }), 0);
    },
  );
  await t.test(
    "Código de respaldo de uso único y cierre de todas las sesiones",
    async () => {
      const data = { email: creds.email, password: randomUUID(), code: backup };
      const results = await Promise.all([
        post(a, "recover", data),
        post(b, "recover", data),
      ]);
      assert.deepEqual(results.map((x) => x.status).sort(), [200, 400]);
      await a.get("/api/library").expect(401);
      await b.get("/api/library").expect(401);
      await post(a, "login", creds).expect(401);
      await post(a, "login", data).expect(200);
    },
  );
  await t.test(
    "Google solo crea lectores y no vincula correos automáticamente",
    async () => {
      const google = request.agent(app);
      await post(google, "google", {}).expect(503);
      env.GOOGLE_CLIENT_ID = "test.apps.googleusercontent.com";
      env.GOOGLE_CLIENT_SECRET = "test";
      const original = app.locals.googleIdentity;
      const start = async (actor, body = {}) => {
        const target = new URL(
          (await post(actor, "google", body).expect(200)).body.url,
        );
        assert.equal(target.hostname, "accounts.google.com");
        assert.equal(target.searchParams.get("code_challenge_method"), "S256");
        assert.equal(
          target.searchParams.get("redirect_uri"),
          "http://localhost:3000/auth/google/callback",
        );
        return (
          "/auth/google/callback?code=sample&state=" +
          target.searchParams.get("state")
        );
      };
      try {
        let identity = {
          sub: "one",
          email: "google@example.test",
          name: "Prueba",
        };
        app.locals.googleIdentity = async () => identity;
        await db.pendingReader.create({
          data: {
            email: identity.email,
            name: "No verificado",
            password: "no-activada",
            tokenHash: "sin-verificar",
            expires: new Date(Date.now() + 60000),
          },
        });
        const flow = await start(google);
        await guest
          .get(flow)
          .expect(302)
          .expect("Location", "/#google-cancelado");
        await google.get(flow).expect(302).expect("Location", "/#biblioteca");
        await google
          .get(flow)
          .expect(302)
          .expect("Location", "/#google-cancelado");
        const account = (await google.get("/api/session")).body.user;
        assert.equal(account.role, "READER");
        assert.equal(account.googleLinked, true);
        assert.equal(
          await db.pendingReader.count({ where: { email: identity.email } }),
          0,
        );
        assert(!("googleSub" in account));
        await google.get("/api/panel").expect(403);
        await post(google, "logout", {}).expect(200);
        await google
          .get(await start(google))
          .expect(302)
          .expect("Location", "/#biblioteca");
        assert.equal(
          (await google.get("/api/session")).body.user.id,
          account.id,
        );
        await post(google, "logout", {}).expect(200);
        identity = { sub: "two", email: user.email, name: "Otra" };
        await google
          .get(await start(google))
          .expect(302)
          .expect("Location", "/#google-vincular");
        await google.get("/api/panel").expect(401);
        await post(writer, "google", { current: randomUUID() }).expect(403);
        await writer
          .get(await start(writer, { current: user.password }))
          .expect(302)
          .expect("Location", "/#biblioteca");
        await google
          .get(await start(google))
          .expect(302)
          .expect("Location", "/#panel");
        await google.get("/api/panel").expect(403);
        assert((await google.get("/api/session")).body.user.requiresMfa);
      } finally {
        app.locals.googleIdentity = original;
        delete env.GOOGLE_CLIENT_ID;
        delete env.GOOGLE_CLIENT_SECRET;
      }
    },
  );
  await t.test(
    "Columna enriquecida, créditos y publicación segura",
    async () => {
      const html =
        '<h2>Entrada</h2><p><strong>Texto</strong> <a href="https://example.org">referencia</a></p><figure data-size="wide"><img src="https://res.cloudinary.com/demo/image/upload/editorial/a.webp" alt="Lima"><figcaption>Plaza<small>Crédito de Ana</small></figcaption></figure><script>ignorar()</script>';
      await post(writer, "works", {
        kind: "Opinión",
        genre: "Cultura",
        price: 0,
        title: "Galería",
        summary: "Bajada",
        articleHtml: html,
        coverCredit: "Ana",
        action: "review",
      }).expect(200);
      const w = await db.work.findFirstOrThrow({ where: { title: "Galería" } });
      assert.match(w.content, /Crédito de Ana/);
      assert.doesNotMatch(w.articleHtml, /script/);
      await post(root, "review/" + w.id, {
        state: "PUBLISHED",
        score: null,
        updated: w.updated,
      }).expect(200);
      const { body } = await guest.get("/api/read/" + w.id).expect(200);
      assert.equal(body.coverCredit, "Ana");
      assert.match(body.articleHtml, /<strong>Texto/);
      assert.match(body.articleHtml, /data-size="wide"/);
      assert(
        !("articleHtml" in (await guest.get("/api/catalog")).body.works[0]),
      );
      await guest.get("/api/pdf/" + w.id).expect(200);
      await guest
        .post("/api/illustrations")
        .set("X-Editorial", "1")
        .expect(401);
    },
  );
  const original = {
    title: "Mar & luz",
    genre: "Relato",
    summary: "Un puerto del Perú.",
    manuscript:
      "## Prólogo\nLa arena caía en mis manos.\n## El puerto\nEl detalle que nadie supo.\n## Fin\nFINAL PRIVADO",
  };
  const editionData = {
    ...original,
    authorName: "María Ñáñez",
    biography: "Escritora peruana",
    rights: "© Autora",
    credits: "Foto de Ana",
    dedication: "Para ti",
    price: "17.50",
    collection: "poesia",
  };
  await t.test(
    "Mesa privada, asignación por obra, cambios y conformidad del autor",
    async () => {
      const operators = {};
      const assignment = {};
      for (const [key, craft] of Object.entries({
        editorId: "EDITOR",
        copyId: "COPY",
        designId: "DESIGN",
      })) {
        const data = {
          name: craft,
          email: "team-" + craft.toLowerCase() + "@example.test",
          craft,
          password: randomUUID(),
        };
        await post(root, "users", data).expect(200);
        const agent = request.agent(app);
        await post(agent, "login", data).expect(200);
        await enroll(agent, data.password);
        operators[craft] = agent;
        assignment[key] = (await agent.get("/api/session")).body.user.id;
      }
      const { EDITOR, COPY, DESIGN } = operators;
      const {
        body: { id },
      } = await post(writer, "editions", original).expect(200);
      const path = "editions/" + id,
        files = "/api/edition-file/" + id + "/";
      const act = (agent, action, revision, values = {}) =>
        post(agent, path, { ...values, action, revision });
      await guest.get("/api/" + path).expect(401);
      await other.get("/api/" + path).expect(403);
      await EDITOR.get("/api/" + path).expect(403);
      await guest.get(files + "cover").expect(403);
      await act(writer, "assign", 1, assignment).expect(403);
      await act(writer, "save", 1, {
        ...editionData,
        excerpt: original.manuscript,
      }).expect(400);
      await act(writer, "save", 1, {
        ...editionData,
        excerpt: "La arena",
        manuscript: original.manuscript + " Revisado.",
      }).expect(200);
      assert.equal(
        (await writer.get("/api/" + path)).body.earlier[0].manuscript,
        original.manuscript,
      );
      await act(root, "assign", 2, assignment).expect(200);
      await act(writer, "submit", 3).expect(200);
      await act(COPY, "approve", 4).expect(403);
      await act(EDITOR, "changes", 4, { note: "Revisar final" }).expect(200);
      await act(writer, "submit", 4).expect(409);
      await act(writer, "submit", 5).expect(200);
      await act(EDITOR, "approve", 6).expect(200);
      await act(COPY, "layout", 7).expect(200);
      await act(DESIGN, "proof", 8).expect(200);
      await act(root, "accept", 9).expect(403);
      await act(writer, "accept", 9).expect(200);
      const w = await db.work.findUnique({ where: { id } });
      await post(root, "review/" + id, {
        state: "PUBLISHED",
        score: 5,
        updated: w.updated,
      }).expect(403);
      const results = await Promise.all([
        act(EDITOR, "publish", 10),
        act(EDITOR, "publish", 10),
      ]);
      assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
      const { body: read } = await guest.get("/api/read/" + id).expect(200);
      assert.equal(read.author.name, editionData.authorName);
      assert.equal(read.content, "La arena");
      assert(!JSON.stringify(read).includes("FINAL PRIVADO"));
      for (const url of ["/api/catalog", "/feed.xml", "/obra/" + id])
        assert(!(await guest.get(url)).text.includes("FINAL PRIVADO"));
      for (const type of ["pdf", "epub"])
        await guest.get(files + type).expect(403);
      const beforePdf = await db.metric.findMany({ where: { workId: id } });
      await guest.get("/api/pdf/" + id).expect(403);
      assert.deepEqual(
        await db.metric.findMany({ where: { workId: id } }),
        beforePdf,
      );
      await writer
        .get(files + "epub")
        .expect(200)
        .expect("content-type", /epub/);
      await guest
        .get(files + "sample")
        .expect(200)
        .expect("content-type", /pdf/);
      await guest
        .get(files + "cover")
        .expect(200)
        .expect("content-type", /jpeg/);
      const sale = await db.order.create({
        data: { workId: id, cents: 2500, titleSnapshot: "=Prueba CSV" },
      });
      const pathDelivery = "delivery/" + sale.id;
      const issue = async () => {
        const { body } = await post(root, pathDelivery, { action: "issue" })
          .expect(200)
          .expect("Cache-Control", /no-store/);
        const remaining = Date.parse(body.expires) - Date.now();
        assert(remaining > 47.99 * 3600000 && remaining <= 48 * 3600000);
        const u = new URL(body.url);
        assert.equal(u.pathname, "/entrega");
        return u.hash.slice(1);
      };
      await guest
        .get("/entrega")
        .expect(200)
        .expect(/Descargar PDF/);
      await post(writer, pathDelivery, { action: "issue" }).expect(403);
      await post(root, pathDelivery, { action: "issue" }).expect(409);
      await post(root, "order/" + sale.id, { status: "Pagado" }).expect(200);
      await db.work.update({
        where: { id },
        data: { launch: new Date(Date.now() + 600000) },
      });
      await post(root, pathDelivery, { action: "issue" }).expect(409);
      await db.work.update({ where: { id }, data: { launch: null } });
      const previous = await issue(),
        key = await issue();
      const download = (key, format = "pdf") =>
        post(guest, "download", { key, format });
      await download(previous).expect(404);
      await download(key, "cover").expect(404);
      for (const format of ["pdf", "epub"])
        await download(key, format)
          .expect(200)
          .expect("Cache-Control", /no-store/)
          .expect("Content-Type", new RegExp(format));
      const report = await root.get("/api/ledger?q=" + sale.id).expect(200);
      assert(!report.text.includes(key) && !report.text.includes("digest"));
      assert(
        report.body.rows[0].delivery.pdfAt &&
          report.body.rows[0].delivery.epubAt,
      );
      assert.equal(report.body.rows[0].status, "Pagado");
      const csv = await root
        .get("/api/ledger?report=csv&q=" + sale.id)
        .expect(200);
      assert(csv.text.includes("'=Prueba CSV"));
      await post(root, pathDelivery, { action: "revoke" }).expect(200);
      await download(key).expect(404);
      const expired = await issue();
      await db.delivery.update({
        where: { orderId: sale.id },
        data: { expires: new Date(0) },
      });
      await download(expired).expect(404);
      const liveKey = await issue();
      await act(root, "hide", 11, { note: "Retirar" }).expect(200);
      await download(liveKey).expect(404);
      await db.order.delete({ where: { id: sale.id } });
      await guest.get(files + "sample").expect(403);
      await guest.get("/api/read/" + id).expect(404);
    },
  );
  await t.test(
    "Libro gratuito con PDF y EPUB, portada y ficha comercial",
    async () => {
      const {
        body: { id },
      } = await post(root, "editions", original).expect(200);
      let revision = 1;
      for (const action of [
        "submit",
        "approve",
        "layout",
        "proof",
        "accept",
        "publish",
      ])
        await post(root, "editions/" + id, {
          action,
          revision: revision++,
        }).expect(200);
      assert.equal(
        (await guest.get("/api/read/" + id)).body.content,
        original.manuscript,
      );
      await guest
        .get("/api/pdf/" + id)
        .expect(200)
        .expect("content-type", /pdf/);
      for (const f of ["epub", "sheet", "back", "qr"])
        await guest.get("/api/edition-file/" + id + "/" + f).expect(200);
    },
  );
  await t.test(
    "Convocatorias, concurso y antología con originales protegidos",
    async () => {
      const call = {
        title: "Nuevas voces",
        kind: "ANTHOLOGY",
        rules: "Solo relatos.",
        deadline: new Date(Date.now() + 86400000),
      };
      await post(writer, "calls", call).expect(403);
      const {
        body: { id },
      } = await post(root, "calls", call).expect(200);
      const submit = "calls/" + id + "/submit";
      const entry = { ...original, byline: "Seudónimo", consent: true };
      await post(other, submit, { ...entry, consent: false }).expect(400);
      await post(other, submit, entry).expect(200);
      await post(other, submit, entry).expect(409);
      await post(writer, submit, { ...entry, title: "En el mar" }).expect(200);
      const entries = (await root.get("/api/calls")).body[0].entries;
      assert.equal(entries.length, 2);
      assert.equal((await guest.get("/api/calls")).body[0].entries.length, 0);
      await other.get("/api/submissions/" + entries[0].id).expect(403);
      const ids = entries.map((x) => x.id);
      const decision = "calls/" + id + "/decision";
      await post(root, decision, { ids: ["unknown"] }).expect(400);
      const { body: book } = await post(root, decision, { ids }).expect(200);
      await post(root, decision, { ids }).expect(409);
      const anthology = (await root.get("/api/editions/" + book.id)).body;
      assert.match(anthology.manuscript, /En el mar/);
      assert.equal(anthology.stage, "DRAFT");
      await guest.get("/api/read/" + book.id).expect(404);
      const contest = (await post(root, "calls", { ...call, kind: "CONTEST" }))
        .body;
      await post(other, "calls/" + contest.id + "/submit", entry).expect(200);
      const winner = (await root.get("/api/calls")).body[0].entries[0];
      const award = (
        await post(root, "calls/" + contest.id + "/decision", {
          ids: [winner.id],
        }).expect(200)
      ).body;
      await other.get("/api/editions/" + award.id).expect(200);
      await other.get("/api/panel").expect(403);
    },
  );
  await t.test(
    "Texto completo solo en obras gratuitas publicadas",
    async () => {
      const search = (q) => guest.get("/api/search").query({ q }).expect(200);
      assert(
        (await search("municipalidad")).body.some(
          (x) => x.id === "demo6" && x.snippet.includes("municipalidad"),
        ),
      );
      assert(!(await search("maleta azul")).body.some((x) => x.id === "demo0"));
      const hidden = (
        await post(writer, "editions", {
          ...original,
          manuscript: "Tortugas secretísimas de marzo",
        }).expect(200)
      ).body;
      assert.equal((await search("tortugas secretísimas")).body.length, 0);
      assert(
        !(await search("FINAL PRIVADO")).body.some((x) => x.id === hidden.id),
      );
      await guest.get("/api/search?q=").expect(400);
    },
  );
  await t.test("Permisos de campañas, perfil y preventa", async () => {
    const data = {
      tags: ["Emilia", "Regreso"],
      mood: "Intriga",
      launch: new Date(Date.now() + 86400000),
    };
    await post(root, "promotion/demo6", data).expect(400);
    await post(writer, "promotion/demo0", data).expect(404);
    await post(root, "promotion/demo0", data).expect(200);
    await post(writer, "campaign/demo0", { label: "Campaña" }).expect(404);
    await post(writer, "profile", {
      name: "Susana",
      bio: "Autora",
      links: "Bio | javascript:prueba",
    }).expect(400);
    await post(writer, "profile", {
      name: "Susana",
      bio: "Autora",
      country: "Perú",
      city: "Lima",
      links: "Mi blog | https://example.test/",
    }).expect(200);
    const account = (await writer.get("/api/session")).body.user;
    assert.equal(account.links[0].label, "Mi blog");
    assert.equal(account.country, "Perú");
    await guest.get("/api/insights").expect(401);
    await other.get("/api/insights").expect(403);
    await writer.get("/api/insights?work=demo0").expect(404);
    await root.get("/api/insights?days=1000").expect(400);
  });
  await t.test(
    "Métricas sin identidades y avance que no retrocede entre envíos",
    async () => {
      const { body: c } = await post(root, "campaign/demo0", {
        label: "Lima",
      }).expect(200);
      const event = {
        campaign: c.id,
        progress: 98,
        reading: true,
        seconds: 60,
        session: randomUUID(),
        source: "Facebook",
      };
      await post(guest, "activity/demo0", event).expect(200);
      await post(guest, "activity/demo0", {
        ...event,
        progress: 30,
        seconds: 2,
        share: true,
      }).expect(200);
      await post(guest, "activity/demo0", { ...event, progress: 110 }).expect(
        400,
      );
      const summary = (
        await root.get("/api/insights?days=7&work=demo0").expect(200)
      ).body;
      assert.equal(summary.daily.length, 7);
      assert.equal(summary.unique, 1);
      assert.equal(summary.works[0].shares, 1);
      assert.equal(summary.works[0].seconds, 60);
      assert.equal(summary.works[0].completed, 1);
      assert.equal(summary.campaigns[0].visits, 1);
      assert.equal(summary.sources[0].source, "Facebook");
      assert(!JSON.stringify(summary).includes(event.session));
      assert(
        !(await writer.get("/api/insights").expect(200)).body.campaigns.length,
      );
    },
  );
  await t.test(
    "Las citas privadas no aparecen en informes sin tres lectores",
    async () => {
      const work = await db.work.findUnique({ where: { id: "demo6" } });
      const value = work.content.slice(0, 30);
      const users = await db.user.findMany({ take: 3 });
      const add = (u, text) =>
        db.readerItem.create({
          data: {
            userId: u.id,
            kind: "notes",
            target: "demo6",
            key: text,
            value: text,
          },
        });
      await add(users[0], value);
      const quotes = async () =>
        (await root.get("/api/insights?work=demo6").expect(200)).body.quotes;
      assert.equal((await quotes()).length, 0);
      await add(users[1], value);
      await add(users[2], value);
      for (const u of users) await add(u, "Texto privado fuera de la obra");
      assert.deepEqual(await quotes(), [{ value, total: 3, target: "demo6" }]);
    },
  );
  await t.test("voto reemplazable y compra manual", async () => {
    for (let stars of [3, 5])
      await post(guest, "vote/demo0", { stars }).expect(200);
    assert.equal(await db.rating.count(), 1);
    const camp = await db.campaign.findFirst({ where: { workId: "demo0" } });
    let { body } = await post(guest, "buy/demo0", { campaign: camp.id }).expect(
      200,
    );
    assert.match(decodeURIComponent(body.url), /preventa/);
    assert(body.url.startsWith("https://wa.me/"));
    let o = await db.order.findFirst();
    await post(writer, "order/" + o.id, { status: "Pagado" }).expect(403);
    await post(root, "order/" + o.id, { status: "Entregado" }).expect(409);
    for (let status of ["Pagado", "Entregado"])
      await post(root, "order/" + o.id, { status }).expect(200);
    const result = (await root.get("/api/insights?work=demo0").expect(200))
      .body;
    assert.equal(result.campaigns[0].sales, 1);
    assert.equal(result.works[0].reservations, 1);
    assert.equal(result.works[0].revenue, o.cents);
    await post(root, "promotion/demo0", {
      tags: [],
      mood: "",
      launch: new Date(0),
    }).expect(200);
    const normal = await post(guest, "buy/demo0", { campaign: camp.id }).expect(
      200,
    );
    assert.match(decodeURIComponent(normal.body.url), /comprar/);
    await post(writer, "settle/" + o.id, { cents: 100 }).expect(403);
    await post(root, "settle/" + o.id, { cents: o.cents + 1 }).expect(409);
    await post(root, "settle/" + o.id, { cents: 100 }).expect(200);
    await post(root, "settle/" + o.id, { cents: 100 }).expect(409);
  });
  await t.test("Portada con versiones y permisos de dirección", async () => {
    const data = {
      revision: 0,
      label: "Destacado",
      heading: "Recomendados",
      hero: "demo0",
      palette: "tinta",
      count: 3,
      rail: false,
      magazine: true,
      announcement: "Novedades",
    };
    await guest.get("/api/control").expect(403);
    await writer.get("/api/front").expect(403);
    await post(writer, "front", data).expect(403);
    await post(root, "front", { ...data, hero: "ausente" }).expect(400);
    await post(root, "front", { ...data, palette: "otra" }).expect(400);
    const responses = await Promise.all([
      post(root, "front", data),
      post(root, "front", data),
    ]);
    assert.deepEqual(responses.map((x) => x.status).sort(), [200, 409]);
    await post(root, "front", {
      ...data,
      revision: 1,
      heading: "Mi selección",
    }).expect(200);
    assert.equal(
      (await guest.get("/api/catalog")).body.front.heading,
      "Mi selección",
    );
    assert.equal(
      (await root.get("/api/front")).body[1].settings.heading,
      "Recomendados",
    );
  });
  await t.test(
    "Venta y liquidación con porcentaje histórico, constancia y referencias privadas",
    async () => {
      const author = await db.user.findUnique({ where: { email: user.email } });
      const w = await db.work.create({
        data: {
          authorId: author.id,
          title: "Otra orilla",
          summary: "Relato",
          cover: "/0.webp",
          kind: "Libro",
          genre: "Ficción",
          content: "Muestra",
          state: "PUBLISHED",
          cents: 1599,
        },
      });
      const agreement = "agreements/" + w.id;
      await post(writer, agreement, { rateBps: 3500, revision: 0 }).expect(403);
      await post(root, agreement, { rateBps: 10001, revision: 0 }).expect(400);
      await post(root, agreement, { rateBps: 3500, revision: 0 }).expect(200);
      await post(guest, "buy/" + w.id, {}).expect(200);
      const o = await db.order.findFirst({ where: { workId: w.id } });
      await post(root, agreement, { rateBps: 5000, revision: 1 }).expect(200);
      await post(root, agreement, { rateBps: 2000, revision: 1 }).expect(409);
      const path = "/api/receipt/" + o.id;
      await writer.get(path).expect(404);
      const summary = async () =>
        (await root.get("/api/launch").expect(200)).body.commerce;
      const beforePayment = await summary();
      assert(beforePayment.commercial >= 1 && beforePayment.missingSample >= 1);
      const pay = { status: "Pagado", reference: "OP-999" };
      await post(root, "order/" + o.id, pay).expect(200);
      assert.equal((await summary()).delivery, beforePayment.delivery + 1);
      await guest.get(path).expect(401);
      await writer.get(path).expect(200).expect("content-type", /pdf/);
      const second = await db.order.create({
        data: { workId: w.id, cents: 1599 },
      });
      await post(root, "order/" + second.id, {
        ...pay,
        reference: "op-999",
      }).expect(409);
      assert.equal(
        (await db.order.findUnique({ where: { id: second.id } })).status,
        "Iniciado",
      );
      await post(root, "order/" + o.id, { status: "Entregado" }).expect(200);
      assert.deepEqual(await summary(), {
        ...beforePayment,
        settlement: beforePayment.settlement + 1,
      });
      const ledger = await root
        .get("/api/ledger?filter=Pendiente&author=" + author.id)
        .expect(200);
      assert.equal(ledger.body.due, 560);
      await writer.get("/api/ledger?author=" + author.id).expect(403);
      await writer.get("/api/ledger-authors").expect(403);
      const results = await Promise.all(
        [1, 2].map(() =>
          post(root, "settle/" + o.id, { cents: 560, reference: "REG-777" }),
        ),
      );
      assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
      assert.deepEqual(await summary(), beforePayment);
      const sales = (await root.get("/api/ledger?filter=Liquidado&q=OP-999"))
        .body;
      assert.equal(sales.total, 1);
      assert.equal(sales.rows[0].rateBps, 3500);
      assert(sales.rows[0].paidAt && sales.rows[0].deliveredAt);
      assert.equal(sales.paid.royalty, 560);
      const own = await writer.get("/api/ledger?filter=Liquidado").expect(200);
      assert.equal(own.body.total, 1);
      const report = await writer
        .get("/api/ledger?report=csv&filter=Liquidado")
        .expect(200);
      assert(
        report.text.includes("Otra orilla") &&
          !report.text.includes("OP-999") &&
          !report.text.includes("REG-777"),
      );
      assert(!own.text.includes("OP-999") && !own.text.includes("REG-777"));
      assert(!(await writer.get("/api/panel")).text.includes("OP-999"));
      const other = await db.order.findFirst({
        where: { workId: "demo0", status: "Entregado" },
      });
      await writer.get("/api/receipt/" + other.id).expect(404);
      await guest.get("/api/ledger").expect(401);
      await root.get("/api/ledger?month=2026-13").expect(400);
    },
  );

  await t.test(
    "Medium aísla cuentas, reanuda lotes y registra una sola copia privada por artículo",
    async () => {
      const archive = "a".repeat(64),
        source = "b".repeat(64),
        selection = [
          {
            source,
            kind: "Panfleto",
            genre: "Ciudad",
            penName: "Voz de Lima",
            cover: true,
            date: true,
            tags: "Lima, Vida",
          },
        ];
      const start = { archive, selection },
        inspect = { archive, sources: [source] };
      await post(guest, "medium/start", start).expect(401);
      await post(writer, "medium/start", {
        archive,
        selection: [{ source, kind: "Libro" }],
      }).expect(400);
      const { revision } = (
        await post(writer, "medium/start", start).expect(200)
      ).body;
      assert.equal(
        (await post(writer, "medium/inspect", inspect)).body.selection[0]
          .penName,
        "Voz de Lima",
      );
      assert.equal(
        (await post(root, "medium/inspect", inspect)).body.selection,
        undefined,
      );
      await post(writer, "medium/asset", {
        archive,
        url: "https://example.org/foo",
      }).expect(400);
      const { v2: cloud } = await import("cloudinary"),
        before = env.CLOUDINARY_URL,
        original = cloud.uploader.upload_stream;
      const cover = "https://res.cloudinary.com/demo/image/upload/portada.webp";
      let calls = 0;
      try {
        env.CLOUDINARY_URL = "simulada";
        cloud.uploader.upload_stream = (opts, cb) => ({
          end(buf) {
            assert.equal(buf.toString("ascii", 8, 12), "WEBP");
            assert.equal(opts.overwrite, false);
            calls++;
            cb(null, { secure_url: cover });
          },
        });
        for (let i = 0; i < 2; i++) {
          const response = await writer
            .post("/api/medium/asset")
            .set("X-Editorial", "1")
            .field("archive", archive)
            .attach("image", "public/hills.webp")
            .expect(200);
          assert.equal(response.body.reused, !!i);
        }
        assert.equal(calls, 1);
      } finally {
        cloud.uploader.upload_stream = original;
        if (before === undefined) delete env.CLOUDINARY_URL;
        else env.CLOUDINARY_URL = before;
      }
      const body = {
        archive,
        source,
        revision,
        title: "Texto importado",
        html:
          '<p>Mi nuevo texto</p><script>alert(1)</script><figure><img src="' +
          cover +
          '"><figcaption>Foto<small>Ana</small></figcaption></figure>',
        cover,
        credit: "Ana",
        originalDate: "2023-08-01",
        originalUrl: "https://medium.com/@ana/prueba",
        state: "PUBLISHED",
        action: "publish",
        cents: 1000,
      };
      await post(root, "medium/draft", body).expect(404);
      const resumed = await post(writer, "medium/start", start).expect(200);
      await post(writer, "medium/draft", body).expect(409);
      body.revision = resumed.body.revision;
      const results = await Promise.all(
        [1, 2].map(() => post(writer, "medium/draft", body).expect(200)),
      );
      const id = results[0].body.id;
      assert.equal(id, results[1].body.id);
      assert(id);
      const work = await db.work.findUnique({
        where: { id },
        include: { imported: true },
      });
      assert.equal(work.state, "DRAFT");
      assert.equal(work.cents, 0);
      assert(work.signatureId);
      assert.equal(work.created.toISOString().slice(0, 10), "2023-08-01");
      assert.equal(work.cover, cover);
      assert.equal(work.coverCredit, "Ana");
      assert.equal(work.imported.originalUrl, body.originalUrl);
      assert.doesNotMatch(work.articleHtml, /script/);
      assert.deepEqual(work.tags, ["Lima", "Vida"]);
      assert.equal(await db.work.count({ where: { title: body.title } }), 1);
      const exportQuery = { cursor: "", drafts: true };
      await post(guest, "export", exportQuery).expect(401);
      await post(writer, "export", {
        ...exportQuery,
        from: "2026-02-01",
        until: "2025-01-01",
      }).expect(400);
      await post(writer, "export", {
        ...exportQuery,
        from: "2025-02-30",
      }).expect(400);
      const archiveQuery = {
        ...exportQuery,
        from: "2023-01-01",
        until: "2023-12-31",
      };
      const ownExport = await post(writer, "export", archiveQuery).expect(200);
      assert.match(ownExport.headers["cache-control"], /no-store/);
      assert.equal(ownExport.body.works[0].id, id);
      assert.equal(ownExport.body.works[0].content, work.content);
      assert(!ownExport.text.includes(user.email));
      assert.equal(
        (await post(root, "export", archiveQuery)).body.works.length,
        0,
      );
      assert.equal(
        (await post(writer, "export", { ...archiveQuery, drafts: false })).body
          .works.length,
        0,
      );
      await guest.get("/api/read/" + id).expect(404);
      assert.equal(
        (await post(root, "medium/inspect", inspect)).body.items.length,
        0,
      );
      assert.equal(
        (await post(writer, "medium/inspect", inspect)).body.items[0].workId,
        id,
      );
      assert.equal(
        (await writer.get("/api/medium/recent").expect(200)).body[0].work.id,
        id,
      );
      assert.deepEqual(
        (await root.get("/api/medium/recent").expect(200)).body,
        [],
      );
      await db.work.delete({ where: { id } });
      assert.equal(
        (await post(writer, "medium/inspect", inspect)).body.items.length,
        0,
      );
    },
  );
  await t.test(
    "Preparación de lanzamiento privada y recuperación por código temporal",
    async () => {
      await guest.get("/api/resources").expect(403);
      await writer.get("/api/resources").expect(403);
      const resources = await root
        .get("/api/resources")
        .expect("Cache-Control", /no-store/)
        .expect(200);
      assert(resources.body.database > 0 && resources.body.rss > 0);
      assert(
        resources.body.files.bytes >= 0 && resources.body.pages.entries >= 0,
      );
      assert(!resources.text.includes(env.DATABASE_URL));
      await guest.get("/api/launch").expect(403);
      await writer.get("/api/launch").expect(403);
      const status = (await root.get("/api/launch").expect(200)).body;
      assert(status.runtime.api.count > 0);
      assert.equal(typeof status.demo, "number");
      assert.equal(typeof status.scheduler, "boolean");
      assert.equal(typeof status.overdue, "number");
      await post(guest, "cloud-test", { confirm: true }).expect(403);
      await post(writer, "cloud-test", { confirm: true }).expect(403);
      await post(root, "cloud-test", {}).expect(400);
      const { v2: cloud } = await import("cloudinary");
      const before = env.CLOUDINARY_URL;
      const { upload, destroy } = cloud.uploader;
      try {
        env.CLOUDINARY_URL = "simulada";
        let created;
        cloud.uploader.upload = async (src, opts) => {
          assert.match(src, /^data:image\/png;base64,/);
          assert.equal(opts.overwrite, false);
          created = opts.public_id;
          return { public_id: created };
        };
        cloud.uploader.destroy = async (id) => {
          assert.equal(id, created);
          return { result: "ok" };
        };
        await post(root, "cloud-test", { confirm: true }).expect(200, {
          ok: true,
        });
        assert.match(created, /^editorial\/diagnostico-/);
        cloud.uploader.destroy = async () => ({ result: "error" });
        await post(root, "cloud-test", { confirm: true }).expect(502);
      } finally {
        cloud.uploader.upload = upload;
        cloud.uploader.destroy = destroy;
        if (before === undefined) delete env.CLOUDINARY_URL;
        else env.CLOUDINARY_URL = before;
      }
      assert(!("key" in status));
      await guest.get("/readyz").expect(200).expect({ ok: true });
      await post(guest, "email-request", {
        email: "ausente@example.test",
      }).expect(503);
      const u = await db.user.findUnique({ where: { email: user.email } });
      const { createHash } = await import("node:crypto");
      const digest = (x) => createHash("sha256").update(x).digest("hex");
      await db.user.update({
        where: { id: u.id },
        data: {
          resetDigest: digest("temporal"),
          resetUntil: new Date(Date.now() + 60000),
        },
      });
      await post(guest, "recover", {
        email: user.email,
        code: "temporal",
        password: "NuevaClaveDePrueba2026",
      }).expect(200);
      await post(guest, "recover", {
        email: user.email,
        code: "temporal",
        password: "NuevaClaveDePrueba2026",
      }).expect(400);
      await db.user.update({
        where: { id: u.id },
        data: { resetDigest: digest("vencido"), resetUntil: new Date(0) },
      });
      await post(guest, "recover", {
        email: user.email,
        code: "vencido",
        password: "NuevaClaveDePrueba2026",
      }).expect(400);
    },
  );

  await t.test(
    "Los originales de pago no salen por lectura, SSR, offline ni descargas",
    async () => {
      const u = await db.user.findUnique({ where: { email: user.email } });
      const w = await db.work.create({
        data: {
          authorId: u.id,
          title: "Privado protegido",
          summary: "Sinopsis",
          kind: "Libro",
          genre: "Novela",
          cents: 1500,
          cover: "/0.webp",
          state: "REVIEW",
          content: "ORIGINAL INACCESIBLE",
          articleHtml: "<p>ORIGINAL INACCESIBLE</p>",
        },
      });
      const review = (sampleText) =>
        post(root, "review/" + w.id, {
          updated: w.updated,
          state: "PUBLISHED",
          score: null,
          sampleText,
        });
      await review("").expect(400);
      await review("palabra ".repeat(1501)).expect(400);
      await review("Muestra autorizada").expect(200);
      let read = (await guest.get("/api/read/" + w.id).expect(200)).body;
      assert.equal(read.content, "Muestra autorizada");
      assert.equal(read.articleHtml, null);
      for (const key of [
        "score",
        "state",
        "scheduled",
        "featured",
        "sampleText",
      ])
        assert(!(key in read));
      assert(!JSON.stringify(read).includes("ORIGINAL INACCESIBLE"));
      assert(
        !(await guest.get("/obra/" + w.id).expect(200)).text.includes(
          "ORIGINAL INACCESIBLE",
        ),
      );
      assert(
        !(await guest.get("/api/catalog")).text.includes(
          "ORIGINAL INACCESIBLE",
        ),
      );
      await guest.get("/api/offline/" + w.id).expect(404);
      await guest.get("/api/pdf/" + w.id).expect(403);
      await guest.get("/api/epub/" + w.id).expect(403);
      await db.work.update({ where: { id: w.id }, data: { sampleText: "" } });
      assert.equal((await guest.get("/api/read/" + w.id)).body.content, "");
    },
  );

  await t.test(
    "Los borradores legales son rutas SSR y conservan enlaces de navegación",
    async () => {
      for (const path of ["/privacidad", "/terminos", "/cookies"]) {
        const { text } = await guest
          .get(path)
          .expect(200)
          .expect("content-type", /html/);
        assert.match(text, /Borrador · revisar con abogado/);
        assert(text.includes('href="' + path + '"'));
        assert(!text.includes('src="/app.js"'));
        assert(!text.includes('src="/boot.js"'));
        assert.match(text, /<main[^>]*><article/);
      }
      assert((await guest.get("/privacidad")).text.includes("29733"));
      assert((await guest.get("/privacidad")).text.includes("correo privado"));
      const sitemap = (await guest.get("/sitemap.xml")).text;
      assert(sitemap.includes("/blog</loc>"));
      assert(!sitemap.includes("/revista</loc>"));
      assert(
        (await guest.get("/terminos")).text.includes("Libro de Reclamaciones"),
      );
      assert((await guest.get("/cookies")).text.includes("visitor"));
      assert((await guest.get("/")).text.includes("<script src="));
    },
  );

  await t.test(
    "Las secciones públicas tienen ruta, contenido SSR y canonical",
    async () => {
      for (const route of [
        "editorial",
        "publicar",
        "herramientas",
        "autores",
        "convocatorias",
      ]) {
        const { text } = await guest.get("/" + route).expect(200);
        assert(
          text.includes(
            'rel="canonical" href="http://localhost:3000/' + route + '"',
          ),
        );
        assert.match(text, /<h1>/);
        assert(!text.includes("Cargando la editorial"));
        assert(
          (await guest.get("/sitemap.xml")).text.includes(
            "/" + route + "</loc>",
          ),
        );
      }
      const directory = (await guest.get("/autores").expect(200)).text;
      const voices = [
        ...directory.matchAll(/<li><a href="\/autor\/([^"]+)"/g),
      ].map((m) => m[1]);
      assert(voices.length > 0);
      assert.equal(new Set(voices).size, voices.length);
      assert((await guest.get("/herramientas")).text.includes("Escribiendo"));
    },
  );

  await t.test(
    "Las rutas inexistentes usan HTML o JSON según su área",
    async () => {
      for (const path of [
        "/no-existe",
        "/obra/no-existe",
        "/autor/no-existe",
      ]) {
        const { text } = await guest
          .get(path)
          .expect(404)
          .expect("content-type", /html/);
        assert(text.includes("Página no encontrada"));
        assert(text.includes('href="/catalogo"'));
        assert(!text.includes('src="/app.js"'));
      }
      for (const path of ["/api/no-existe", "/api/read/no-existe"]) {
        const { body } = await guest
          .get(path)
          .expect(404)
          .expect("content-type", /json/);
        assert(body.error);
      }
    },
  );

  await t.test(
    "Las listas SSR paginan con enlaces reales y muestran portada y sinopsis",
    async () => {
      const u = await db.user.findUnique({ where: { email: user.email } });
      await db.work.createMany({
        data: Array.from({ length: 28 }, (_, i) => ({
          authorId: u.id,
          title: "Página " + i,
          summary: "Resumen paginado " + i,
          cover: "/0.webp",
          kind: i < 14 ? "Libro" : "Opinión",
          genre: "Opinión",
          content: "Texto",
          cents: 0,
          state: "PUBLISHED",
        })),
      });
      for (const route of ["/catalogo", "/blog"]) {
        const first = (await guest.get(route).expect(200)).text;
        const second = (await guest.get(route + "?pagina=2").expect(200)).text;
        assert(first.includes('rel="next" href="' + route + '?pagina=2"'));
        assert(second.includes('rel="prev" href="' + route + '?pagina=1"'));
        assert(
          second.includes(
            'rel="canonical" href="http://localhost:3000' +
              route +
              '?pagina=2"',
          ),
        );
        assert(first.includes('src="/0.webp"'));
        assert(first.includes("Resumen paginado"));
        await guest.get(route + "?pagina=100000").expect(404);
        await guest.get(route + "?pagina=-1").expect(400);
      }
    },
  );

  await t.test(
    "La cookie manipulada se rechaza y solo entran cinco navegadores por IP y obra",
    async () => {
      const u = await db.user.findUnique({ where: { email: user.email } });
      const w = await db.work.create({
        data: {
          authorId: u.id,
          title: "Votación",
          summary: "Prueba",
          cover: "/0.webp",
          kind: "Opinión",
          genre: "Opinión",
          cents: 0,
          state: "PUBLISHED",
          content: "Lectura",
        },
      });
      for (const endpoint of ["vote", "applause", "activity"]) {
        await request(app)
          .post("/api/" + endpoint + "/" + w.id)
          .set("X-Editorial", "1")
          .set("Cookie", "visitor=identidad-inventada")
          .send({
            stars: 5,
            on: true,
            session: "a".repeat(32),
            reading: true,
            progress: 10,
            seconds: 5,
          })
          .expect(400);
      }
      const agents = Array.from({ length: 6 }, () => request.agent(app));
      for (const a of agents) await a.get("/api/session").expect(200);
      const responses = await Promise.all(
        agents.map((a) => post(a, "vote/" + w.id, { stars: 4 })),
      );
      assert.deepEqual(
        responses.map((r) => r.status).sort(),
        [200, 200, 200, 200, 200, 429],
      );
      const allowed = agents[responses.findIndex((r) => r.status === 200)];
      await post(allowed, "vote/" + w.id, { stars: 5 }).expect(200);
      assert.equal(await db.rating.count({ where: { workId: w.id } }), 5);
    },
  );

  await t.test(
    "Los clics repetidos crean un solo pedido por navegador, obra y hora",
    async () => {
      const u = await db.user.findUnique({ where: { email: user.email } });
      const work = await db.work.create({
        data: {
          authorId: u.id,
          title: "Compra única",
          summary: "Prueba",
          kind: "Libro",
          genre: "Novela",
          cents: 2200,
          cover: "/0.webp",
          state: "PUBLISHED",
          content: "Original privado",
        },
      });
      const { body: campaign } = await post(root, "campaign/" + work.id, {
        label: "Lanzamiento",
      }).expect(200);
      const one = request.agent(app),
        two = request.agent(app);
      await one.get("/api/session");
      await two.get("/api/session");
      const results = await Promise.all(
        [1, 2, 3].map(() =>
          post(one, "buy/" + work.id, { campaign: campaign.id }),
        ),
      );
      assert(
        results.every((r) => r.status === 200),
        JSON.stringify(results.map((r) => [r.status, r.body])),
      );
      assert.equal(new Set(results.map((r) => r.body.url)).size, 1);
      assert.equal(await db.order.count({ where: { workId: work.id } }), 1);
      await post(two, "buy/" + work.id, { campaign: campaign.id }).expect(200);
      assert.equal(await db.order.count({ where: { workId: work.id } }), 2);
      const stats = (await root.get("/api/insights?work=" + work.id)).body;
      assert.equal(stats.campaigns[0].clicks, 2);
      const order = await db.order.findFirst({ where: { workId: work.id } });
      await db.work.update({ where: { id: work.id }, data: { cents: 3300 } });
      const again = (await post(one, "buy/" + work.id, {})).body;
      assert(again.url.includes("22.00"));
      assert.equal(
        (await db.order.findUnique({ where: { id: order.id } })).cents,
        2200,
      );
    },
  );

  await t.test(
    "Segundo factor opcional, códigos no reutilizables y cierre de otras sesiones",
    async () => {
      const u = await db.user.findUnique({ where: { email: user.email } });
      // La recuperación de contraseña de una prueba anterior revocó la sesión del escritor.
      const secure = request.agent(app),
        otherSession = request.agent(app);
      const creds = { email: user.email, password: "NuevaClaveDePrueba2026" };
      await post(secure, "login", creds)
        .set("X-Forwarded-For", "198.51.100.12")
        .expect(200);
      await post(secure, "mfa-recover", { code: writerCode }).expect(200);
      await secure.get("/api/panel").expect(403);
      await post(otherSession, "login", creds)
        .set("X-Forwarded-For", "198.51.100.12")
        .expect(200);
      const { body: setup } = await post(secure, "mfa-start", {
        current: creds.password,
      }).expect(200);
      await post(secure, "mfa-confirm", { code: "abc" }).expect(400);
      const firstCode = totpCode(setup.secret);
      const { body: enabled } = await post(secure, "mfa-confirm", {
        code: firstCode,
      }).expect(200);
      await otherSession.get("/api/panel").expect(401);
      assert(
        !JSON.stringify((await secure.get("/api/session")).body.user).includes(
          setup.secret,
        ),
      );
      assert(
        !(
          await db.user.findUnique({ where: { id: u.id } })
        ).totpSecret.includes(setup.secret),
      );
      await post(otherSession, "login", creds)
        .set("X-Forwarded-For", "198.51.100.12")
        .expect(200);
      await otherSession.get("/api/panel").expect(403);
      await post(otherSession, "mfa-verify", {
        code: firstCode,
      }).expect(409);
      await post(otherSession, "mfa-recover", {
        code: enabled.codes[0],
      }).expect(200);
      await post(otherSession, "mfa-recover", {
        code: enabled.codes[0],
      }).expect(400);
      await secure.get("/api/panel").expect(401);
      assert.equal(await db.mfaCode.count({ where: { userId: u.id } }), 0);
    },
  );

  await t.test(
    "Un código de registro vencido o incorrecto no activa ni abre sesión",
    async () => {
      const { createHash } = await import("node:crypto");
      const email = "expired-reader@example.test";
      await db.pendingReader.create({
        data: {
          email,
          name: "Pendiente",
          password: "sin-activar",
          tokenHash: createHash("sha256").update("caducado").digest("hex"),
          expires: new Date(0),
        },
      });
      const pending = request.agent(app);
      await post(pending, "verify-reader", {
        email,
        code: "incorrecto",
      }).expect(400);
      await post(pending, "verify-reader", { email, code: "caducado" }).expect(
        400,
      );
      assert.equal(await db.user.count({ where: { email } }), 0);
      await pending.get("/api/library").expect(401);
    },
  );

  await t.test(
    "La limpieza periódica conserva sesiones vigentes y elimina solo caducadas",
    async () => {
      const u = await db.user.findUnique({ where: { email: user.email } });
      await db.session.createMany({
        data: [
          { hash: "caducada-auditoria", userId: u.id, expires: new Date(0) },
          {
            hash: "vigente-auditoria",
            userId: u.id,
            expires: new Date(Date.now() + 60000),
          },
        ],
      });
      await cleanExpiredSessions(db);
      assert.equal(
        await db.session.count({ where: { hash: "caducada-auditoria" } }),
        0,
      );
      assert.equal(
        await db.session.count({ where: { hash: "vigente-auditoria" } }),
        1,
      );
    },
  );

  await t.test(
    "Las fechas updated inválidas producen 400 sin consultar Prisma",
    async () => {
      await post(root, "review/demo0", {
        state: "PUBLISHED",
        score: null,
        updated: "no-es-fecha",
      }).expect(400);
      await post(root, "works", {
        ...baseWork,
        id: "demo0",
        updated: "no-es-fecha",
      }).expect(400);
    },
  );

  await t.test(
    "Calentar la caché con una cuenta autorizada no abre el original comercial",
    async () => {
      const e = await db.edition.findFirst({
        where: { work: { cents: { gt: 0 } } },
        select: { workId: true },
      });
      assert(e);
      await root.get("/api/edition-file/" + e.workId + "/pdf").expect(200);
      await guest.get("/api/edition-file/" + e.workId + "/pdf").expect(403);
    },
  );

  await t.test(
    "Los recursos compilados usan hash, compresión y caché inmutable",
    async () => {
      const { readFile } = await import("node:fs/promises");
      const manifest = JSON.parse(
        await readFile("public/assets/manifest.json", "utf8"),
      );
      assert.match(manifest.client, /\.[a-f0-9]{16}\.js$/);
      await guest
        .get(manifest.client)
        .set("Accept-Encoding", "gzip")
        .expect(200)
        .expect("Cache-Control", /31536000.*immutable/)
        .expect("Content-Encoding", /gzip/);
      const html = (await guest.get("/")).text;
      assert(html.includes('src="' + manifest.client + '"'));
      assert(html.includes('src="' + manifest.boot + '"'));
      assert(!html.includes('src="/app.js"'));
      const sw = await guest
        .get("/sw.js")
        .expect(200)
        .expect("Cache-Control", /no-cache/);
      assert.equal(sw.text, await readFile("public" + manifest.worker, "utf8"));
    },
  );

  await t.test(
    "El catálogo cacheable no contiene sesión ni emite cookies",
    async () => {
      const response = await root
        .get("/api/catalog")
        .expect(200)
        .expect("Cache-Control", /s-maxage=60/);
      assert(!("user" in response.body));
      assert(!response.headers["set-cookie"]);
      assert(!response.text.includes(env.SUPERADMIN_EMAIL));
      const fresh = await request(app)
        .get("/api/session")
        .expect(200)
        .expect("Cache-Control", /no-store/);
      assert.equal(fresh.body.user, null);
      assert(fresh.headers["set-cookie"].some((v) => v.startsWith("visitor=")));
      const active = (await root.get("/api/session").expect(200)).body;
      assert.equal(active.user.role, "SUPERADMIN");
    },
  );

  await t.test(
    "Las portadas JPG antiguas resuelven a recursos WebP",
    async () => {
      for (let i = 0; i < 4; i++) {
        await guest
          .get("/revista" + i + ".jpg")
          .redirects(1)
          .expect(200)
          .expect("content-type", /webp/);
      }
    },
  );

  await t.test(
    "El cron externo requiere token y publica una entrega una sola vez",
    async () => {
      const u = await db.user.findUnique({ where: { email: user.email } });
      const row = await db.work.create({
        data: {
          authorId: u.id,
          title: "Programada por cron",
          summary: "Prueba",
          kind: "Opinión",
          genre: "Opinión",
          content: "Lectura",
          cents: 0,
          cover: "/0.webp",
          state: "REVIEW",
          scheduled: new Date(0),
        },
      });
      env.PUBLICATION_TOKEN = "secreto-de-cron-exclusivo-de-prueba-123456789";
      try {
        await post(guest, "release-due", {}).expect(401);
        await post(guest, "release-due", {})
          .set("Authorization", "Bearer incorrecto")
          .expect(401);
        await Promise.all(
          [1, 2].map(() =>
            post(guest, "release-due", {})
              .set("Authorization", "Bearer " + env.PUBLICATION_TOKEN)
              .expect(200),
          ),
        );
        assert.equal(
          (await db.work.findUnique({ where: { id: row.id } })).state,
          "PUBLISHED",
        );
        assert.equal(
          await db.alert.count({ where: { workId: row.id, userId: u.id } }),
          1,
        );
      } finally {
        delete env.PUBLICATION_TOKEN;
      }
    },
  );
  await t.test("Panel separa obras, audiencia y ventas por área", async () => {
    await root.get("/api/panel?area=otra").expect(400);
    for (const [area, id, excluded] of [
      ["blog", "demo6", "demo0"],
      ["editorial", "demo0", "demo6"],
    ]) {
      const { body } = await root.get("/api/panel?area=" + area).expect(200);
      assert(body.works.some((w) => w.id === id));
      assert(
        body.works.every(
          (w) => (w.kind === "Libro") === (area === "editorial"),
        ),
      );
      assert(!body.stats.some((row) => row.workId === excluded));
      assert(!body.comments.some((row) => row.workId === excluded));
      if (area === "blog") {
        assert.deepEqual(body.orders, []);
        assert.deepEqual(body.pending, []);
        assert.equal(body.sales, null);
      }
    }
  });
  const blogWriter = request.agent(app);
  const blogCreds = {
    email: "blog-regresion@example.test",
    name: "Autor de regresión",
    password: randomUUID(),
  };
  await post(root, "users", blogCreds).expect(200);
  await post(blogWriter, "login", blogCreds).expect(200);
  await enroll(blogWriter, blogCreds.password);
  await t.test(
    "Dos pestañas que editan una firma conservan una sola versión y permiten recuperar el original",
    async () => {
      const original = {
        ...baseWork,
        kind: "Panfleto",
        signature: "pen",
        penName: "Firma compartida de prueba",
        action: "draft",
      };
      const { body: d } = await post(blogWriter, "works", original).expect(200);
      const { body: link } = await post(
        blogWriter,
        "preview/" + d.id,
        {},
      ).expect(200);
      const { body: preview } = await post(guest, "preview-open", link).expect(
        200,
      );
      assert(!("signatureId" in preview));
      assert(!("seriesId" in preview));
      const replies = await Promise.all(
        ["Una pestaña", "Otra pestaña"].map((content) =>
          post(blogWriter, "works", {
            ...original,
            id: d.id,
            updated: d.updated,
            content,
            action: "auto",
          }),
        ),
      );
      assert.deepEqual(replies.map((r) => r.status).sort(), [200, 409]);
      const current = await db.work.findUniqueOrThrow({ where: { id: d.id } });
      assert.equal(
        current.content,
        replies[0].status === 200 ? "Una pestaña" : "Otra pestaña",
      );
      const {
        body: { versions },
      } = await blogWriter.get("/api/history/" + d.id).expect(200);
      assert.equal(versions.length, 1);
      await post(blogWriter, "restore/" + d.id, {
        version: versions[0].id,
        updated: current.updated,
      }).expect(200);
      const restored = await db.work.findUniqueOrThrow({ where: { id: d.id } });
      assert.equal(restored.content, original.content);
      assert.equal(restored.signatureId, current.signatureId);
    },
  );
  await t.test(
    "Publicación directa conserva permisos, revisión de libros y control de versiones",
    async () => {
      const data = {
        kind: "Opinión",
        price: "0",
        action: "publish",
        title: "Columna directa de prueba",
        summary: "Bajada",
        genre: "Ciudad",
        content: "Texto directo público",
      };
      await post(guest, "works", data).expect(401);
      await post(a, "works", data).expect(403);
      for (const kind of ["Libro", "Ensayo"])
        await post(blogWriter, "works", { ...data, kind }).expect(403);
      const { body: work } = await post(blogWriter, "works", data).expect(200);
      assert.equal(
        (await guest.get("/api/read/" + work.id).expect(200)).body.content,
        data.content,
      );
      await post(root, "blog-draft/" + work.id, {
        updated: work.updated,
      }).expect(409);
      const preview = { updated: work.updated };
      const changes = await Promise.all([
        post(blogWriter, "blog-draft/" + work.id, preview),
        post(blogWriter, "blog-draft/" + work.id, preview),
      ]);
      assert.deepEqual(changes.map((r) => r.status).sort(), [200, 409]);
      await guest.get("/api/read/" + work.id).expect(404);
      const current = await db.work.findUniqueOrThrow({
        where: { id: work.id },
      });
      await post(blogWriter, "works", {
        ...data,
        id: work.id,
        updated: work.updated,
      }).expect(409);
      const { body: published } = await post(blogWriter, "works", {
        ...data,
        id: work.id,
        updated: current.updated.toISOString(),
      }).expect(200);
      await guest.get("/api/read/" + published.id).expect(200);
      const owner = await db.user.findUniqueOrThrow({
        where: { email: blogCreds.email },
      });
      assert.equal(
        await db.alert.count({ where: { workId: work.id, userId: owner.id } }),
        2,
      );
      assert.equal(await db.revision.count({ where: { workId: work.id } }), 2);
      await db.work.update({
        where: { id: work.id },
        data: { state: "HIDDEN" },
      });
    },
  );
  await t.test(
    "El seudónimo se conserva en lectura, perfiles, metadatos y descargas",
    async () => {
      const owner = await db.user.findUniqueOrThrow({
        where: { email: blogCreds.email },
      });
      await db.user.update({
        where: { id: owner.id },
        data: {
          bio: "Biografía de la cuenta real",
          photo: "/0.webp",
          banner: "/1.webp",
          website: "https://cuenta-real.example.test",
          city: "Lima",
          country: "Perú",
          links: [
            { label: "Cuenta real", href: "https://cuenta-real.example.test" },
          ],
        },
      });
      const data = {
        kind: "Panfleto",
        price: "0",
        action: "publish",
        signature: "pen",
        penName: "Firma reservada de prueba",
        title: "Panfleto de identidad separada",
        summary: "Bajada pública",
        genre: "Sociedad",
        content: "Cuerpo público de prueba",
      };
      const { body: saved } = await post(blogWriter, "works", data).expect(200);
      const publicWork = (await guest.get("/api/catalog")).body.works.find(
        (w) => w.id === saved.id,
      );
      const aliasSearch = (
        await post(guest, "discover", { books: false, q: data.penName }).expect(
          200,
        )
      ).body;
      const aliasCard = aliasSearch.works.find((x) => x.id === saved.id);
      assert.deepEqual(aliasCard.author, { name: data.penName });
      assert(!JSON.stringify(aliasCard).includes(owner.id));
      const publicId = publicWork.authorId;
      assert.match(publicId, /^firma-[0-9a-f]{32}$/);
      const { createHash } = await import("node:crypto");
      const legacy =
        "firma-" +
        createHash("sha256")
          .update(owner.id + "\0" + data.penName)
          .digest("hex")
          .slice(0, 32);
      assert.notEqual(publicId, legacy);
      await guest.get("/autor/" + legacy).expect(404);
      await guest.get("/api/history/" + saved.id).expect(401);
      await a.get("/api/history/" + saved.id).expect(403);
      await post(blogWriter, "comments/" + saved.id, {
        body: "Comentario de la firma",
      })
        .set("X-Forwarded-For", "198.51.100.46")
        .expect(200);
      assert.equal(
        (await db.response.findFirstOrThrow({ where: { workId: saved.id } }))
          .name,
        data.penName,
      );
      const follow = (target, on = true) =>
        post(a, "library", { kind: "follow", target, on, userId });
      await follow(owner.id).expect(404);
      await follow(publicId).expect(200);
      await follow(publicId).expect(200);
      await post(a, "alerts", { notify: true }).expect(200);
      const alertsFor = (workId) =>
        db.alert.count({ where: { userId, workId } });
      const publishAs = async (penName) =>
        (
          await post(blogWriter, "works", {
            ...data,
            penName,
            title: "Otra entrega de " + penName,
          }).expect(200)
        ).body.id;
      assert.equal(await alertsFor(await publishAs(data.penName)), 1);
      assert.equal(await alertsFor(await publishAs("Otra firma")), 0);
      assert.equal(publicWork.author.name, data.penName);
      for (const key of [
        "bio",
        "photo",
        "banner",
        "website",
        "city",
        "country",
      ])
        assert.equal(publicWork.author[key], "");
      assert.deepEqual(publicWork.author.links, []);
      assert(!JSON.stringify(publicWork).includes(owner.id));
      assert(!JSON.stringify(publicWork).includes(owner.name));
      const reading = (await guest.get("/api/read/" + saved.id).expect(200))
        .body;
      assert.equal(reading.authorId, publicId);
      assert.equal(reading.author.name, data.penName);
      assert.equal(
        (await guest.get("/api/offline/" + saved.id).expect(200)).body.author,
        data.penName,
      );
      for (const route of ["/obra/" + saved.id, "/autor/" + publicId]) {
        const html = (await guest.get(route).expect(200)).text;
        assert(html.includes(data.penName));
        assert(!html.includes("/autor/" + owner.id));
      }
      const named = await post(blogWriter, "works", {
        kind: "Opinión",
        price: "0",
        action: "publish",
        title: "Texto firmado con nombre",
        summary: "Firma visible",
        genre: "Ciudad",
        content: "Otro contenido público",
      }).expect(200);
      assert.equal(await alertsFor(named.body.id), 0);
      await follow(publicId, false).expect(200);
      assert.equal(await alertsFor(await publishAs(data.penName)), 0);
      await post(a, "alerts", { notify: false }).expect(200);
      const realProfile = (await guest.get("/autor/" + owner.id).expect(200))
        .text;
      assert(!realProfile.includes(data.title));
      const xml = (await guest.get("/sitemap.xml")).text;
      assert(xml.includes("/autor/" + publicId));
      const epub = await guest
        .get("/api/epub/" + saved.id)
        .buffer(true)
        .parse((s, done) => {
          const chunks = [];
          s.on("data", (x) => chunks.push(x));
          s.on("end", () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      assert(
        strFromU8(unzipSync(epub.body)["book.opf"]).includes(data.penName),
      );
      await guest.get("/api/pdf/" + saved.id).expect(200);
      await db.work.update({
        where: { id: saved.id },
        data: { state: "HIDDEN" },
      });
    },
  );
  await t.test(
    "Los comentarios de invitados exigen correo privado y conservan moderación",
    async () => {
      const contact = "contacto-privado@example.test";
      const send = (data) =>
        post(guest, "comments/demo6", data).set(
          "X-Forwarded-For",
          "198.51.100.45",
        );
      await send({ body: "Sin correo" }).expect(400);
      await send({ email: "invalido", body: "Correo inválido" }).expect(400);
      await send({
        email: contact,
        website: "https://spam.example.test",
        body: "Trampa",
      }).expect(400);
      await send({
        email: contact,
        body: "Comentario con contacto privado",
      }).expect(200);
      const row = await db.response.findFirstOrThrow({
        where: { email: contact },
      });
      assert(!row.approved);
      assert.equal(row.name, "Lector");
      const before = (await guest.get("/api/read/demo6")).body.responses;
      assert(!before.some((r) => r.id === row.id));
      await post(root, "moderate/" + row.id, { action: "approve" }).expect(200);
      const after = (await guest.get("/api/read/demo6")).body.responses.find(
        (r) => r.id === row.id,
      );
      assert(after);
      assert(!("email" in after));
      assert(!JSON.stringify(after).includes(contact));
      await post(root, "moderate/" + row.id, { action: "remove" }).expect(200);
    },
  );
  await t.test("Cierre y revocación de sesiones", async () => {
    const author = await db.user.findUnique({ where: { email: user.email } });
    await post(root, "reset/" + author.id, {}).expect(200);
    await writer.get("/api/panel").expect(401);
    await post(root, "logout", {}).expect(200);
    await root.get("/api/panel").expect(401);
  });
});
