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
    await post(root, "logout", {}).expect(200);
    await root.get("/api/panel").expect(401);
  });
});
