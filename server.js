import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { PrismaClient } from "@prisma/client";
import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { readFileSync } from "node:fs";
import multer from "multer";
import sharp from "sharp";
import { v2 as cloud } from "cloudinary";
import PDF from "pdfkit";
export const db = new PrismaClient(),
  app = express();
const env = process.env,
  prod = env.NODE_ENV === "production",
  base = (
    env.PUBLIC_URL ||
    env.RENDER_EXTERNAL_URL ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
const token = () => randomBytes(32).toString("hex"),
  digest = (x) => createHash("sha256").update(x).digest("hex");
const hash = async (p, s = token()) =>
  s + ":" + (await promisify(scrypt)(p, s, 64)).toString("hex");
const check = (ok, status = 400, message = "Datos inválidos") => {
  if (!ok) throw Object.assign(new Error(message), { codeHttp: status });
};
function field(s, n = 120) {
  check(typeof s === "string" && s.trim() && s.length <= n);
  return s.trim();
}
function email(s) {
  let x = field(s, 240).toLowerCase();
  check(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
  return x;
}
function pass(s) {
  check(
    typeof s === "string" && s.trim().length >= 14 && s.length <= 200,
    400,
    "Usa de 14 a 200 caracteres",
  );
  return s;
}
export async function init() {
  if (!(await db.user.count({ where: { role: "SUPERADMIN" } }))) {
    await db.user.create({
      data: {
        name: "No Para Todos",
        email: email(env.SUPERADMIN_EMAIL),
        password: await hash(pass(env.SUPERADMIN_PASSWORD)),
        role: "SUPERADMIN",
      },
    });
  }
  if (env.SEED_DEMO === "true") {
    for (const [i, { name, bio, ...work }] of JSON.parse(
      readFileSync("examples.json"),
    ).entries()) {
      let author = await db.user.upsert({
        where: { email: name.replaceAll(" ", "") + "@demo.invalid" },
        update: {},
        create: {
          email: name.replaceAll(" ", "") + "@demo.invalid",
          name,
          bio,
          password: "disabled",
        },
      });
      await db.work.upsert({
        where: { id: "demo" + i },
        update: {},
        create: {
          id: "demo" + i,
          created: new Date(Date.UTC(2026, 0, 12 - i)),
          ...work,
          authorId: author.id,
          state: "PUBLISHED",
        },
      });
    }
  }
}
app.set("trust proxy", 1);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "script-src": ["'self'"],
        "script-src-attr": ["'unsafe-inline'"],
        "img-src": ["'self'", "https://res.cloudinary.com", "data:"],
        "upgrade-insecure-requests": prod ? [] : null,
      },
    },
  }),
);
app.get("/healthz", (_, res) => res.json({ ok: true }));
app.use(
  express.static("public"),
  cookieParser(),
  express.json({ limit: "400kb" }),
);
const limit = (limit) =>
  rateLimit({
    windowMs: 600000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "Demasiadas solicitudes. Intenta más tarde." },
  });
const safeUser = { id: true, name: true, bio: true, photo: true };
const publicWork = { state: "PUBLISHED" };
const signed = (r, s, next) =>
  r.user ? next() : s.status(401).json({ error: "Inicia sesión" });
function admin(r, s, next) {
  check(r.user?.role === "SUPERADMIN", 403, "Acceso restringido");
  next();
}
const cookie = { httpOnly: true, secure: prod, sameSite: "lax", path: "/" };
app.use("/api", async (r, s, next) => {
  s.set("Cache-Control", "no-store");
  if (r.method !== "GET")
    check(
      r.get("X-Editorial") === "1" &&
        (!r.get("origin") || r.get("origin") === base),
      403,
    );
  if (r.cookies.sid)
    r.user = (
      await db.session.findFirst({
        where: { hash: digest(r.cookies.sid), expires: { gt: new Date() } },
        select: { user: { select: { ...safeUser, role: true } } },
      })
    )?.user;
  next();
});
app.post("/api/login", limit(10), async (r, s) => {
  let u = await db.user.findUnique({ where: { email: email(r.body.email) } });
  field(r.body.password, 200);
  let actual = await hash(
    r.body.password,
    u?.password.split(":")[0] || token(),
  );
  check(
    u &&
      actual.length === u.password.length &&
      timingSafeEqual(Buffer.from(actual), Buffer.from(u.password)),
    401,
    "Credenciales incorrectas",
  );
  let id = token(),
    maxAge = 86400000;
  await db.session.deleteMany({ where: { expires: { lt: new Date() } } });
  await db.session.create({
    data: {
      hash: digest(id),
      userId: u.id,
      expires: new Date(Date.now() + maxAge),
    },
  });
  s.cookie("sid", id, { ...cookie, maxAge }).json({ ok: true });
});
app.post("/api/logout", async (r, s) => {
  if (r.cookies.sid)
    await db.session.deleteMany({ where: { hash: digest(r.cookies.sid) } });
  s.clearCookie("sid", cookie).json({ ok: true });
});
app.post("/api/password", signed, limit(8), async (r, s) => {
  const u = await db.user.findUniqueOrThrow({ where: { id: r.user.id } });
  const actual = await hash(pass(r.body.current), u.password.split(":")[0]);
  check(
    actual.length === u.password.length &&
      timingSafeEqual(Buffer.from(actual), Buffer.from(u.password)),
    403,
    "Contraseña incorrecta",
  );
  const password = await hash(pass(r.body.password));
  await db.$transaction([
    db.user.update({
      where: { id: u.id, password: u.password },
      data: { password },
    }),
    db.session.deleteMany({ where: { userId: u.id } }),
  ]);
  s.clearCookie("sid", cookie).json({ ok: true });
});
app.post("/api/users", admin, async (r, s) => {
  let b = r.body;
  await db.user.create({
    data: {
      email: email(b.email),
      name: field(b.name),
      password: await hash(pass(b.password)),
    },
  });
  s.json({ ok: true });
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5000000, files: 1, fields: 12, fieldSize: 350000 },
}).single("image");
async function image(file) {
  if (!file) return undefined;
  check(env.CLOUDINARY_URL, 503, "Falta configurar Cloudinary");
  const input = sharp(file.buffer, { limitInputPixels: 16000000 });
  check(["jpeg", "png", "webp"].includes((await input.metadata()).format));
  const buffer = await input
    .rotate()
    .resize(1200, 1800, { fit: "inside", withoutEnlargement: true })
    .webp()
    .toBuffer();
  return new Promise((resolve, reject) =>
    cloud.uploader
      .upload_stream({ folder: "editorial" }, (err, out) =>
        err ? reject(err) : resolve(out.secure_url),
      )
      .end(buffer),
  );
}
app.post("/api/profile", signed, upload, async (r, s) => {
  await db.user.update({
    where: { id: r.user.id },
    data: {
      name: field(r.body.name),
      bio: field(r.body.bio, 1500),
      photo: await image(r.file),
    },
  });
  s.json({ ok: true });
});
app.post("/api/works", signed, upload, async (r, s) => {
  let b = r.body,
    kind = field(b.kind),
    cents = Math.round(Number(b.price) * 100);
  check(
    ["Libro", "Opinión", "Panfleto", "Ensayo", "Relato", "Poema"].includes(
      kind,
    ) &&
      Number.isInteger(cents) &&
      cents >= 0 &&
      cents <= 1000000 &&
      (kind === "Libro" || !cents),
  );
  let data = {
    kind,
    cents,
    title: field(b.title),
    genre: field(b.genre),
    summary: field(b.summary, 1500),
    content: field(b.content, 80000),
    state: b.action === "review" ? "REVIEW" : "DRAFT",
  };
  if (b.id) {
    let where = {
      id: b.id,
      authorId: r.user.id,
      state: "DRAFT",
      updated: new Date(b.updated),
    };
    check(
      await db.work.findFirst({ where }),
      409,
      "Borrador modificado o bloqueado",
    );
    check(
      (
        await db.work.updateMany({
          where,
          data: { ...data, cover: await image(r.file) },
        })
      ).count,
      409,
    );
  } else
    await db.work.create({
      data: {
        ...data,
        authorId: r.user.id,
        cover: (await image(r.file)) || "/hills.webp",
      },
    });
  s.json({ ok: true });
});
app.post("/api/review/:id", admin, async (r, s) => {
  let { state, score, featured } = r.body;
  check(
    ["PUBLISHED", "DRAFT", "HIDDEN"].includes(state) &&
      (score === null || (Number.isFinite(score) && score >= 1 && score <= 5)),
  );
  let where = { id: r.params.id, updated: new Date(r.body.updated) };
  await db.$transaction(async (tx) => {
    if (featured)
      await tx.work.updateMany({
        where: { featured: true, id: { not: r.params.id } },
        data: { featured: false },
      });
    check(
      (
        await tx.work.updateMany({
          where,
          data: { state, score, featured: !!featured && state === "PUBLISHED" },
        })
      ).count,
      409,
      "Actualiza el panel",
    );
  });
  s.json({ ok: true });
});
app.get("/api/panel", signed, async (r, s) => {
  let root = r.user.role === "SUPERADMIN";
  let works = await db.work.findMany({
    where: root ? {} : { authorId: r.user.id },
    include: { author: { select: safeUser } },
    orderBy: { updated: "desc" },
  });
  let orders = await db.order.findMany({
    where: root ? {} : { work: { authorId: r.user.id } },
    include: { work: { select: { title: true } } },
    orderBy: { created: "desc" },
    take: 100,
  });
  s.json({ works, orders });
});
app.get("/api/catalog", async (r, s) => {
  let works = await db.work.findMany({
    where: publicWork,
    omit: { content: true },
    include: { author: { select: safeUser } },
    orderBy: [{ featured: "desc" }, { created: "desc" }],
  });
  let ratings = await db.rating.groupBy({
    by: ["workId"],
    _avg: { stars: true },
    _count: true,
  });
  const map = new Map(ratings.map((x) => [x.workId, x]));
  if (!r.cookies.visitor)
    s.cookie("visitor", token(), { ...cookie, maxAge: 31536000000 });
  s.json({
    contact: /^\d{9,15}$/.test(env.WHATSAPP_NUMBER || "")
      ? env.WHATSAPP_NUMBER
      : null,
    user: r.user,
    works: works.map((w) => ({
      ...w,
      average: map.get(w.id)?._avg.stars,
      count: map.get(w.id)?._count || 0,
    })),
  });
});
async function published(id) {
  let w = await db.work.findFirst({
    where: { id, ...publicWork },
    include: { author: { select: safeUser } },
  });
  check(w, 404, "Publicación no disponible");
  return w;
}
app.get("/api/read/:id", async (r, s) => s.json(await published(r.params.id)));
app.get("/api/pdf/:id", limit(40), async (r, s) => {
  let w = await published(r.params.id);
  check(!w.cents, 403);
  let doc = new PDF({ size: "A4", margin: 56 });
  s.attachment(w.id + ".pdf");
  doc.pipe(s);
  doc
    .fillColor("#a92217")
    .fontSize(12)
    .text("NO PARA TODOS.   /   " + w.kind)
    .moveDown()
    .fillColor("#222")
    .font("Times-Roman")
    .fontSize(27)
    .text(w.title)
    .fontSize(16)
    .text(w.author.name)
    .moveDown()
    .fontSize(14)
    .text(w.content.replaceAll("\n---\n", "\n\n"), { lineGap: 5 });
  doc.end();
});
app.post("/api/vote/:id", limit(35), async (r, s) => {
  let visitor = digest(r.cookies.visitor || ""),
    stars = r.body.stars,
    workId = r.params.id;
  check(
    r.cookies.visitor && Number.isInteger(stars) && stars >= 1 && stars <= 5,
  );
  await published(workId);
  await db.rating.upsert({
    where: { workId_visitor: { workId, visitor } },
    create: { workId, visitor, stars },
    update: { stars },
  });
  s.json({ ok: true });
});
app.post("/api/buy/:id", limit(15), async (r, s) => {
  let w = await published(r.params.id);
  check(w.cents);
  check(
    /^\d{9,15}$/.test(env.WHATSAPP_NUMBER || ""),
    503,
    "WhatsApp pendiente de configuración",
  );
  let o = await db.order.create({ data: { workId: w.id, cents: w.cents } });
  s.json({
    url:
      "https://wa.me/" +
      env.WHATSAPP_NUMBER +
      "?text=" +
      encodeURIComponent(
        "Hola, quiero comprar «" +
          w.title +
          "» de " +
          w.author.name +
          " en PDF y EPUB por S/ " +
          (w.cents / 100).toFixed(2) +
          ". Pedido " +
          o.id +
          ". ¿Cómo realizo el pago?",
      ),
  });
});
app.post("/api/order/:id", admin, async (r, s) => {
  let status = r.body.status;
  check(["Pagado", "Entregado", "Cancelado"].includes(status));
  check(
    (
      await db.order.updateMany({
        where: {
          id: r.params.id,
          status: status === "Entregado" ? "Pagado" : "Iniciado",
        },
        data: { status },
      })
    ).count,
    409,
  );
  s.json({ ok: true });
});
const template = readFileSync("template.html", "utf8");
const escape = (x) =>
  x.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
app.get(["/", "/obra/:id"], async (r, s) => {
  let w = r.params.id ? await published(r.params.id) : null;
  const meta = w
    ? {
        title: w.title,
        description: w.summary,
        image: new URL(w.cover, base).href,
        url: base + "/obra/" + w.id,
        type: "article",
      }
    : {};
  s.send(
    template.replace(
      "<title>",
      () =>
        Object.entries(meta)
          .map(
            ([k, v]) =>
              '<meta property="og:' + k + '" content="' + escape(v) + '">',
          )
          .join("") + "<title>",
    ),
  );
});
app.use((err, r, s, next) => {
  if (s.headersSent) return next(err);
  let code =
    err.codeHttp ||
    (err.code === "P2002"
      ? 409
      : err instanceof multer.MulterError || err.status === 400
        ? 400
        : 500);
  if (code === 500) console.error(err.name, err.code);
  s.status(code).json({
    error: err.codeHttp
      ? err.message
      : code === 409
        ? "Registro duplicado"
        : "No se pudo procesar la solicitud",
  });
});
if (import.meta.main) {
  await init();
  app.listen(Number(env.PORT || 3000), "0.0.0.0");
}
