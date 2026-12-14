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
  const user = {
    email: "author@example.test",
    name: "Autor",
    password: randomUUID(),
  };
  await t.test("catálogo y vistas públicas sin credenciales", async () => {
    let { body } = await guest.get("/api/catalog").expect(200);
    assert.equal(body.works.length, 10);
    assert(!JSON.stringify(body).includes("password"));
    assert(!("content" in body.works[0]));
    await guest.get("/").expect(200);
    await guest
      .get("/obra/demo6")
      .expect(200)
      .expect(/og:title/);
    await guest.get("/api/pdf/demo6").expect(200).expect("content-type", /pdf/);
    await guest.get("/api/pdf/demo0").expect(403);
  });
  await t.test("sesiones, permisos y origen", async () => {
    await guest.get("/api/panel").expect(401);
    await post(root, "login", {
      email: env.SUPERADMIN_EMAIL,
      password: env.SUPERADMIN_PASSWORD,
    }).expect(200);
    await post(root, "users", user)
      .set("Origin", "https://example.invalid")
      .expect(403);
    await post(root, "users", user).expect(200);
    await post(writer, "login", user).expect(200);
    await post(writer, "users", user).expect(403);
    await post(writer, "review/demo1", {}).expect(403);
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
    await post(guest, "visit/demo6", {}).expect(200);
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
    await guest.get("/revista").expect(200);
    await guest
      .get("/sitemap.xml")
      .expect(200)
      .expect(/obra\/demo6/);
    for (const name of ["pdf.mjs", "pdf.worker.mjs", "zip.mjs"])
      await guest.get("/vendor/" + name).expect(200);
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
  await t.test("Registro opcional y permisos de lector", async () => {
    const res = await post(a, "register", {
      ...creds,
      role: "SUPERADMIN",
    }).expect(200);
    backup = res.body.backup;
    const session = (await a.get("/api/catalog")).body.user;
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
        const account = (await google.get("/api/catalog")).body.user;
        assert.equal(account.role, "READER");
        assert.equal(account.googleLinked, true);
        assert(!("googleSub" in account));
        await google.get("/api/panel").expect(403);
        await post(google, "logout", {}).expect(200);
        await google
          .get(await start(google))
          .expect(302)
          .expect("Location", "/#biblioteca");
        assert.equal(
          (await google.get("/api/catalog")).body.user.id,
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
        await google.get("/api/panel").expect(200);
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
  await t.test("voto reemplazable y compra manual", async () => {
    for (let stars of [3, 5])
      await post(guest, "vote/demo0", { stars }).expect(200);
    assert.equal(await db.rating.count(), 1);
    let { body } = await post(guest, "buy/demo0", {}).expect(200);
    assert(body.url.startsWith("https://wa.me/"));
    let o = await db.order.findFirst();
    await post(writer, "order/" + o.id, { status: "Pagado" }).expect(403);
    await post(root, "order/" + o.id, { status: "Entregado" }).expect(409);
    for (let status of ["Pagado", "Entregado"])
      await post(root, "order/" + o.id, { status }).expect(200);
    await post(writer, "settle/" + o.id, { cents: 100 }).expect(403);
    await post(root, "settle/" + o.id, { cents: o.cents + 1 }).expect(409);
    await post(root, "settle/" + o.id, { cents: 100 }).expect(200);
    await post(root, "settle/" + o.id, { cents: 100 }).expect(409);
    const author = await db.user.findUnique({ where: { email: user.email } });
    await post(root, "reset/" + author.id, {}).expect(200);
    await writer.get("/api/panel").expect(401);
    await post(root, "logout", {}).expect(200);
    await root.get("/api/panel").expect(401);
  });
});
