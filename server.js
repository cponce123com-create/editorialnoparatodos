import { resourceRoutes } from "./resources.js";
import { deliveryRoutes } from "./delivery.js";
import {
  cachedPage,
  sendPage,
  publicationChanges,
  afterWrite,
} from "./public-cache.js";
import { mediumRoutes } from "./medium-routes.js";
import { catalogRoute } from "./catalog.js";
import { runtime } from "./runtime.js";
import compression from "compression";
import {
  isDirectPost,
  signatureId,
  publicByline,
  publicAuthorWhere,
} from "./blog.js";
import { assetRoutes, assetTemplate } from "./assets.js";
import { files, editionFileKey } from "./generated.js";
import { parseUpdated } from "./dates.js";
import { captureError } from "./errors.js";
import { installShutdown } from "./shutdown.js";
import { cleanExpiredSessions } from "./sessions.js";
import { equalCredential } from "./credentials.js";
import { mfaRoutes } from "./mfa.js";
import { totpKey } from "./totp.js";
import {
  visitorSecret,
  issueVisitor,
  validVisitor,
  voteIP,
} from "./visitors.js";
import { descriptionText } from "./meta.js";
import { sitemapEntries, sitemapXML } from "./sitemap.js";
import { publicPages } from "./public-pages.js";
import { legalRoutes, staticPage } from "./legal.js";
import { publicText, readingFields, validateSample } from "./samples.js";
import { launchRoutes } from "./operations.js";
import { management } from "./management.js";
import { folios } from "./folios.js";
import { reach, campaignFor, preorder } from "./reach.js";
import { production } from "./production.js";
import { epub as editionEPUB, pdf as editionPDF } from "./books.js";
import { publishing, remember, releaseDue } from "./publishing.js";
import { googleRoutes } from "./google.js";
import { cleanArticle, plainArticle } from "./article.js";
import { readerRoutes, alertUsers, onPublication } from "./readers.js";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { PrismaClient } from "@prisma/client";
import { randomBytes, createHash, scrypt } from "node:crypto";
import { promisify } from "node:util";
import { readFileSync, statSync } from "node:fs";
import multer from "multer";
import sharp from "sharp";
import { v2 as cloud } from "cloudinary";
import PDF from "pdfkit";
export const db = new PrismaClient().$extends(publicationChanges),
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
  visitorSecret();
  totpKey();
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
app.use((req, _res, next) => {
  if (env.DEBUG_IP === "true")
    console.info(
      JSON.stringify({
        ip: req.ip,
        forwardedFor: req.get("X-Forwarded-For") || null,
      }),
    );
  next();
});
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "frame-src": ["https://www.youtube-nocookie.com"],
        "media-src": ["'self'", "https:"],
        "script-src": ["'self'"],
        "script-src-attr": ["'none'"],
        "connect-src": ["'self'", "https://res.cloudinary.com"],
        "img-src": ["'self'", "https://res.cloudinary.com", "data:", "blob:"],
        "upgrade-insecure-requests": prod ? [] : null,
      },
    },
  }),
);
app.use(compression());
assetRoutes(app);
app.get("/lora.woff2", (_, s) =>
  s.sendFile(
    "node_modules/@fontsource/lora/files/lora-latin-400-normal.woff2",
    { root: process.cwd(), maxAge: "7d" },
  ),
);
for (const size of [192, 512]) {
  let icon;
  app.get("/app-" + size + ".png", async (_, s) => {
    icon ??= await sharp("public/cuervo.webp")
      .resize(size * 0.75, size * 0.75)
      .extend({
        top: size / 8,
        bottom: size / 8,
        left: size / 8,
        right: size / 8,
        background: "#fbf9f3",
      })
      .flatten({ background: "#fbf9f3" })
      .png()
      .toBuffer();
    s.type("png").send(icon);
  });
}
app.get("/healthz", (_, res) => res.json({ ok: true }));
app.use(
  express.static("public", {
    setHeaders(res, path) {
      if (/\.(webp|jpg|woff2)$/.test(path))
        res.set("Cache-Control", "public, max-age=86400");
    },
  }),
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
const safeUser = {
  country: true,
  links: true,
  website: true,
  city: true,
  banner: true,
  id: true,
  name: true,
  bio: true,
  photo: true,
};
const publicWork = { state: "PUBLISHED" };
const signed = (r, s, next) =>
  r.user ? next() : s.status(401).json({ error: "Inicia sesión" });
function editorial(r, s, next) {
  signed(r, s, () => {
    check(r.user.role !== "READER", 403, "Solo para escritores");
    next();
  });
}
function admin(r, s, next) {
  check(r.user?.role === "SUPERADMIN", 403, "Acceso restringido");
  next();
}
const cookie = { httpOnly: true, secure: prod, sameSite: "lax", path: "/" };
app.use("/api", afterWrite, runtime.observe, async (r, s, next) => {
  s.set({
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
  });
  check(!r.is("application/json") || (r.body && !Array.isArray(r.body)), 400);
  if (r.method !== "GET") check(r.get("sec-fetch-site") !== "cross-site", 403);
  if (r.method !== "GET")
    check(
      r.get("X-Editorial") === "1" &&
        (!r.get("origin") || r.get("origin") === base),
      403,
    );
  if (!validVisitor(r.cookies.visitor)) delete r.cookies.visitor;
  if (r.cookies.sid && r.path !== "/catalog") {
    const session = await db.session.findFirst({
      where: { hash: digest(r.cookies.sid), expires: { gt: new Date() } },
      select: {
        mfa: true,
        user: {
          select: {
            ...safeUser,
            role: true,
            craft: true,
            googleSub: true,
            password: true,
            totpEnabled: true,
          },
        },
      },
    });
    const account = session?.user;
    r.sessionHash = digest(r.cookies.sid);
    if (account) {
      const { password, googleSub, ...rest } = account;
      r.user = {
        ...rest,
        requiresMfa:
          (account.totpEnabled ||
            ["ADMIN", "SUPERADMIN"].includes(account.role)) &&
          !session.mfa,
        googleLinked: !!googleSub,
        googleOnly: password === "google-only",
      };
    }
  }
  if (
    r.user?.requiresMfa &&
    ![
      "/catalog",
      "/session",
      "/login",
      "/logout",
      "/mfa-start",
      "/mfa-confirm",
      "/mfa-verify",
      "/mfa-recover",
    ].includes(r.path)
  ) {
    return s.status(403).json({
      error: "Completa la autenticación de dos factores",
      requiresMfa: true,
    });
  }
  next();
});
mfaRoutes({ app, db, signed, limit, check, hash, digest });
launchRoutes({
  app,
  db,
  admin,
  signed,
  limit,
  check,
  email,
  field,
  token,
  digest,
  base,
});
resourceRoutes({ app, db, admin, limit });
deliveryRoutes({ app, db, admin, limit, check, base, token, digest });
management({ app, db, check, field, admin, editorial, limit });
folios({ app, db, check, field, signed, admin, limit, digest });
reach({ app, db, editorial, check, field, digest, limit });
publishing({ app, db, editorial, limit, field, check, token, digest, signed });
googleRoutes({
  app,
  base,
  db,
  token,
  digest,
  limit,
  cookie,
  email,
  check,
  hash,
  pass,
});
readerRoutes({
  app,
  db,
  limit,
  signed,
  field,
  email,
  check,
  pass,
  hash,
  token,
  digest,
  cookie,
  base,
});
app.post("/api/login", limit(10), async (r, s) => {
  let u = await db.user.findUnique({ where: { email: email(r.body.email) } });
  field(r.body.password, 200);
  let actual = await hash(
    r.body.password,
    u?.password.split(":")[0] || token(),
  );
  const id = token(),
    maxAge = 86400000;
  const valid =
    u &&
    (await db.$transaction(async (tx) => {
      // Serializa los intentos de la misma cuenta, incluso desde IP distintas.
      const [account] =
        await tx.$queryRaw`SELECT password FROM "User" WHERE id=${u.id} FOR UPDATE`;
      if (!account || !equalCredential(account.password, u.password))
        return false;
      const where = { userId: u.id };
      const prior = await tx.loginThrottle.findUnique({ where });
      if (prior?.blockedUntil > Date.now()) return false;
      if (!equalCredential(actual, u.password)) {
        const failures = (prior?.failures || 0) + 1;
        const blockedUntil =
          failures < 5
            ? null
            : new Date(
                Date.now() +
                  Math.min(900000, 30000 * 2 ** Math.min(failures - 5, 5)),
              );
        await tx.loginThrottle.upsert({
          where,
          create: { ...where, failures, blockedUntil },
          update: { failures, blockedUntil },
        });
        return false;
      }
      if (prior?.failures)
        await tx.loginThrottle.update({
          where,
          data: { failures: 0, blockedUntil: null },
        });
      await tx.session.create({
        data: {
          hash: digest(id),
          userId: u.id,
          expires: new Date(Date.now() + maxAge),
        },
      });
      return true;
    }));
  check(valid, 401, "Credenciales incorrectas");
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
  check(equalCredential(actual, u.password), 403, "Contraseña incorrecta");
  const password = await hash(pass(r.body.password)),
    backup = token().slice(0, 32);
  await db.$transaction([
    db.user.update({
      where: { id: u.id, password: u.password },
      data: {
        password,
        backup: digest(backup),
        resetUntil: null,
        resetDigest: null,
      },
    }),
    db.session.deleteMany({ where: { userId: u.id } }),
  ]);
  s.clearCookie("sid", cookie).json({ backup });
});
app.post("/api/users", admin, async (r, s) => {
  let b = r.body;
  check(
    b.craft === undefined ||
      ["AUTHOR", "COPY", "DESIGN", "EDITOR"].includes(b.craft),
  );
  await db.user.create({
    data: {
      craft: b.craft || "AUTHOR",
      email: email(b.email),
      name: field(b.name),
      password: await hash(pass(b.password)),
    },
  });
  s.json({ ok: true });
});
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5000000, files: 1, fields: 24, fieldSize: 350000 },
}).single("image");
production({
  app,
  db,
  signed,
  admin,
  editorial,
  check,
  limit,
  field,
  base,
  upload,
  metric,
});
async function image(file, publicId) {
  if (!file) return undefined;
  check(env.CLOUDINARY_URL, 503, "Falta configurar Cloudinary");
  const input = sharp(file.buffer, {
    limitInputPixels: 16000000,
    sequentialRead: true,
  });
  try {
    check(["jpeg", "png", "webp"].includes((await input.metadata()).format));
    const buffer = await input
      .rotate()
      .resize(1200, 1800, { fit: "inside", withoutEnlargement: true })
      .webp()
      .toBuffer();
    return new Promise((resolve, reject) =>
      cloud.uploader
        .upload_stream(
          {
            folder: "editorial",
            ...(publicId ? { public_id: publicId, overwrite: false } : {}),
          },
          (err, out) => (err ? reject(err) : resolve(out.secure_url)),
        )
        .end(buffer),
    );
  } catch {
    check(
      false,
      400,
      "Imagen no válida o demasiado grande. Usa JPEG, PNG o WebP de hasta 16 megapíxeles.",
    );
  }
}
app.post("/api/export", editorial, limit(300), async (r, s) => {
  const { cursor, from, until, drafts } = r.body;
  check(
    typeof drafts === "boolean" &&
      typeof cursor === "string" &&
      cursor.length < 150,
  );
  const date = (value, end) => {
    check(typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value));
    const d = new Date(
      value + "T" + (end ? "23:59:59.999" : "00:00:00") + "-05:00",
    );
    const day = new Date(value + "T00:00:00Z");
    check(
      Number.isFinite(+d) &&
        Number.isFinite(+day) &&
        day.toISOString().slice(0, 10) === value,
      400,
      "Fecha no válida",
    );
    return d;
  };
  const created = {
    ...(from ? { gte: date(from, false) } : {}),
    ...(until ? { lte: date(until, true) } : {}),
  };
  check(!from || !until || from <= until, 400, "Revisa el intervalo de fechas");
  const rows = await db.work.findMany({
    where: {
      authorId: r.user.id,
      state: { in: drafts ? ["PUBLISHED", "DRAFT"] : ["PUBLISHED"] },
      created,
      ...(cursor ? { id: { gt: cursor } } : {}),
    },
    orderBy: { id: "asc" },
    take: 6,
    select: {
      id: true,
      title: true,
      summary: true,
      kind: true,
      genre: true,
      cents: true,
      state: true,
      created: true,
      updated: true,
      penName: true,
      author: { select: { name: true } },
      articleHtml: true,
      content: true,
      sampleText: true,
      cover: true,
      coverAlt: true,
      coverCaption: true,
      coverCredit: true,
      gallery: true,
      tags: true,
      mood: true,
      season: true,
      episode: true,
      series: { select: { title: true } },
      imported: { select: { originalDate: true, originalUrl: true } },
    },
  });
  const works = rows.slice(0, 5).map((w) => ({
    ...w,
    articleHtml: w.articleHtml ? cleanArticle(w.articleHtml) : null,
  }));
  s.set("Cache-Control", "private, no-store").json({
    owner: r.user.id,
    works,
    next: rows.length > 5 ? works.at(-1).id : null,
  });
});
mediumRoutes({ app, db, editorial, check, limit, field, upload, image });
app.post("/api/cloud-test", admin, limit(5), async (r, s) => {
  check(r.body.confirm === true);
  check(env.CLOUDINARY_URL, 503, "Falta configurar Cloudinary");
  const id = "editorial/diagnostico-" + token();
  const buffer = await sharp({
    create: { width: 8, height: 8, channels: 3, background: "#18332c" },
  })
    .png()
    .toBuffer();
  const result = await cloud.uploader.upload(
    "data:image/png;base64," + buffer.toString("base64"),
    { public_id: id, overwrite: false, timeout: 15000 },
  );
  check(result.public_id === id, 502, "Respuesta de imagen inesperada");
  const removed = await cloud.uploader.destroy(id, { timeout: 15000 });
  check(
    removed.result === "ok",
    502,
    "Revisa la eliminación en Cloudinary de " + id,
  );
  s.json({ ok: true });
});
app.post("/api/illustrations", editorial, limit(45), upload, async (r, s) => {
  check(r.file, 400, "Selecciona una imagen");
  const src = await image(r.file);
  s.json({ src });
});
const profileFiles = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5000000, files: 2, fields: 10 },
}).fields([
  { name: "image", maxCount: 1 },
  { name: "banner", maxCount: 1 },
]);
app.post("/api/profile", editorial, limit(30), profileFiles, async (r, s) => {
  const links = (r.body.links || "")
    .split("\n")
    .filter((x) => x.trim())
    .map((x) => {
      const [label, href] = x.split("|").map((v) => v.trim());
      check(
        label &&
          label.length <= 45 &&
          href &&
          href.length < 500 &&
          URL.canParse(href) &&
          new URL(href).protocol === "https:",
        400,
        "Escribe un enlace por línea con el formato Nombre | https://...",
      );
      return { label, href };
    });
  check(links.length <= 6, 400, "Máximo seis enlaces");
  const site = r.body.website?.trim() || "";
  check(
    !site ||
      (site.length < 500 &&
        URL.canParse(site) &&
        new URL(site).protocol === "https:"),
    400,
    "Utiliza un enlace https válido",
  );
  await db.user.update({
    where: { id: r.user.id },
    data: {
      name: field(r.body.name),
      bio: field(r.body.bio, 1500),
      photo: await image(r.files?.image?.[0]),
      banner: await image(r.files?.banner?.[0]),
      website: site,
      links,
      country: r.body.country?.trim() ? field(r.body.country, 80) : "",
      city: r.body.city ? field(r.body.city, 100) : "",
    },
  });
  s.json({ ok: true });
});
const workFiles = multer({
  storage: multer.memoryStorage(),
  limits: { files: 5, fileSize: 5000000, fields: 24, fieldSize: 350000 },
}).fields([
  { name: "image", maxCount: 1 },
  { name: "gallery", maxCount: 4 },
]);
app.post("/api/works", editorial, limit(240), workFiles, async (r, s) => {
  let b = r.body,
    kind = field(b.kind),
    cents = Math.round(Number(b.price) * 100);
  check(
    [
      "Libro",
      "Opinión",
      "Panfleto",
      "Ensayo",
      "Relato",
      "Poema",
      "Capítulo",
    ].includes(kind) &&
      Number.isInteger(cents) &&
      cents >= 0 &&
      cents <= 1000000 &&
      (kind === "Libro" || !cents),
  );
  const articleHtml =
    kind !== "Libro" && b.articleHtml
      ? cleanArticle(field(b.articleHtml, 200000))
      : null;
  const optional = (x, n) => (x ? field(x, n) : "");
  const auto = b.action === "auto";
  check([undefined, "auto", "draft", "review", "publish"].includes(b.action));
  check(
    b.action !== "publish" || isDirectPost(kind),
    403,
    "Los libros y otros formatos conservan su revisión editorial",
  );
  const penName =
    kind === "Panfleto" && b.signature === "pen" ? field(b.penName, 60) : "";
  const draftField = (v, n = 120) =>
    auto && (!v || !String(v).trim()) ? "" : field(v, n);
  if (b.newKey) check(/^draft[a-f0-9]{32}$/.test(b.newKey));
  let data = {
    penName,
    articleHtml,
    coverCaption: optional(b.coverCaption, 300),
    coverCredit: optional(b.coverCredit, 180),
    coverAlt: optional(b.coverAlt, 300),
    kind,
    cents,
    title: draftField(b.title),
    genre: draftField(b.genre),
    summary: draftField(b.summary, 1500),
    content: draftField(
      articleHtml ? plainArticle(articleHtml) : b.content,
      80000,
    ),
    state:
      b.action === "publish"
        ? "PUBLISHED"
        : b.action === "review"
          ? "REVIEW"
          : "DRAFT",
  };
  if (b.sampleText !== undefined) data.sampleText = String(b.sampleText).trim();
  if (data.cents && data.sampleText) validateSample(data.sampleText);
  data.minutes = Math.max(1, Math.ceil(data.content.split(/\s+/).length / 210));
  const where = b.id
    ? {
        id: field(b.id),
        authorId: r.user.id,
        state: "DRAFT",
        updated: parseUpdated(b.updated),
      }
    : null;
  if (b.seriesId !== undefined) {
    const seriesId = b.seriesId || null,
      season = Number(b.season || 1),
      episode = Number(b.episode || 1);
    if (seriesId)
      check(
        !cents &&
          (await db.series.findFirst({
            where: { id: field(seriesId), authorId: r.user.id },
          })),
        400,
        "Elige una serie propia y una entrega gratuita",
      );
    check(
      [season, episode].every(
        (n) => Number.isInteger(n) && n >= 1 && n <= 9999,
      ),
    );
    Object.assign(data, { seriesId, season, episode });
  }
  const prior = where ? await db.work.findFirst({ where }) : null;
  if (where) check(prior, 409, "Borrador modificado o bloqueado");
  // Do not associate a private signature with a public account-owned series.
  if (penName) data.seriesId = null;
  check(
    !cents || !(data.seriesId === undefined ? prior?.seriesId : data.seriesId),
    400,
    "Las entregas de series son gratuitas.",
  );
  data.cover = await image(r.files?.image?.[0]);
  if (r.files?.gallery || b.clearGallery) {
    data.gallery = [];
    for (const file of r.files?.gallery || [])
      data.gallery.push(await image(file));
  }
  const select = { id: true, updated: true, cover: true };
  let saved;
  if (where) {
    saved = await db.$transaction(async (tx) => {
      data.signatureId = await signatureId(tx, r.user.id, penName);
      const rows = await tx.work.updateManyAndReturn({
        where,
        data: {
          ...data,
          updated: new Date(Math.max(Date.now(), where.updated.getTime() + 1)),
        },
        select,
      });
      check(
        rows.length,
        409,
        "Otra pestaña guardó cambios. Copia tu texto y vuelve a abrir la publicación.",
      );
      await remember(tx, prior);
      if (data.state === "PUBLISHED") {
        await tx.preview.deleteMany({ where: { workId: prior.id } });
        await onPublication(tx, {
          ...prior,
          ...data,
          author: { name: r.user.name },
        });
      }
      return rows[0];
    });
  } else {
    saved = await db.$transaction(async (tx) => {
      data.signatureId = await signatureId(tx, r.user.id, penName);
      const work = await tx.work.create({
        data: {
          ...data,
          id: b.newKey || undefined,
          authorId: r.user.id,
          cover: data.cover || "/hills.webp",
        },
        select,
      });
      if (data.state === "PUBLISHED")
        await onPublication(tx, {
          ...data,
          id: work.id,
          authorId: r.user.id,
          author: { name: r.user.name },
        });
      return work;
    });
  }
  s.json({ ok: true, ...saved });
});
app.post("/api/blog-draft/:id", editorial, limit(30), async (r, s) => {
  const where = {
    id: r.params.id,
    authorId: r.user.id,
    kind: { in: ["Opinión", "Panfleto"] },
    state: "PUBLISHED",
    updated: parseUpdated(r.body.updated),
    edition: null,
  };
  await db.$transaction(async (tx) => {
    const previous = await tx.work.findFirst({ where });
    check(
      previous,
      409,
      "Actualiza el panel. Solo puedes retirar tus propios artículos publicados",
    );
    const result = await tx.work.updateMany({
      where,
      data: { state: "DRAFT", featured: false, scheduled: null },
    });
    check(result.count, 409, "Otra pestaña modificó la publicación");
    await remember(tx, previous);
  });
  s.json({ ok: true });
});
app.post("/api/review/:id", admin, async (r, s) => {
  let { state, score, featured } = r.body;
  check(
    ["PUBLISHED", "DRAFT", "HIDDEN"].includes(state) &&
      (score === null || (Number.isFinite(score) && score >= 1 && score <= 5)),
  );
  let where = { id: r.params.id, updated: parseUpdated(r.body.updated) };
  await db.$transaction(async (tx) => {
    const previous = await tx.work.findFirst({
      where,
      include: { author: { select: { name: true } } },
    });
    check(previous, 409, "Actualiza el panel");
    check(
      !(await tx.edition.findUnique({
        where: { workId: previous.id },
        select: { workId: true },
      })),
      403,
      "Utiliza la mesa editorial",
    );
    if (state === "PUBLISHED")
      check(
        previous.title &&
          previous.summary &&
          previous.genre &&
          previous.content,
        400,
        "Completa el borrador antes de publicarlo",
      );
    const confirmedSample =
      previous.cents && state === "PUBLISHED"
        ? validateSample(r.body.sampleText ?? previous.sampleText)
        : undefined;
    const scheduled =
      state === "PUBLISHED" && r.body.scheduled
        ? new Date(r.body.scheduled)
        : null;
    if (scheduled) {
      check(
        scheduled > new Date() && previous.state === "REVIEW",
        400,
        "Solo puedes programar entregas en revisión para una fecha futura",
      );
      state = "REVIEW";
      featured = false;
    }
    if (featured)
      await tx.work.updateMany({
        where: { featured: true, id: { not: r.params.id } },
        data: { featured: false },
      });
    check(
      (
        await tx.work.updateMany({
          where,
          data: {
            state,
            scheduled,
            sampleText: confirmedSample,
            score,
            featured: !!featured && state === "PUBLISHED",
          },
        })
      ).count,
      409,
      "Actualiza el panel",
    );
    if (["PUBLISHED", "HIDDEN"].includes(state))
      await tx.preview.deleteMany({ where: { workId: previous.id } });
    if (state === "PUBLISHED" && previous.state !== "PUBLISHED")
      await onPublication(tx, previous);
    if (state === "DRAFT" && previous.state !== "DRAFT")
      await alertUsers(
        tx,
        previous.id,
        [previous.authorId],
        "Vuelve a borrador · " + previous.title,
      );
  });
  if (import.meta.main) planReleases();
  s.json({ ok: true });
});
app.get("/api/panel-editor", editorial, async (r, s) => {
  const id = r.query.obra;
  check(id === undefined || (typeof id === "string" && id.length > 0));
  const [series, work] = await Promise.all([
    db.series.findMany({
      where: { authorId: r.user.id },
      orderBy: { title: "asc" },
    }),
    id
      ? db.work.findFirst({
          where: {
            id,
            edition: null,
            ...(r.user.role === "SUPERADMIN" ? {} : { authorId: r.user.id }),
          },
          include: { author: { select: safeUser } },
        })
      : null,
  ]);
  check(!id || work, 404, "Obra no disponible");
  s.json({ series, works: work ? [work] : [] });
});
app.get("/api/panel", editorial, async (r, s) => {
  let root = r.user.role === "SUPERADMIN";
  const area = r.query.area;
  check([undefined, "editorial", "blog"].includes(area));
  const kind =
    area === "blog"
      ? { kind: { not: "Libro" } }
      : area === "editorial"
        ? { kind: "Libro" }
        : {};
  const work = { ...kind, ...(root ? {} : { authorId: r.user.id }) };
  const scope = { work };
  const financial = area !== "blog";
  let works = await db.work.findMany({
    where: { edition: null, ...work },
    ...(area
      ? {
          select: {
            id: true,
            title: true,
            kind: true,
            authorId: true,
            author: { select: { name: true } },
            cover: true,
            state: true,
            scheduled: true,
            updated: true,
            seriesId: true,
            season: true,
            episode: true,
          },
        }
      : { include: { author: { select: safeUser } } }),
    orderBy: { updated: "desc" },
  });
  let orders = financial
    ? await db.order.findMany({
        select: {
          id: true,
          status: true,
          workId: true,
          cents: true,
          created: true,
          preorder: true,
          work: { select: { title: true } },
        },
        where: scope,
        orderBy: { created: "desc" },
        take: 100,
      })
    : [];
  const stats = await db.metric.groupBy({
    by: ["workId"],
    where: scope,
    _sum: { reads: true, downloads: true },
  });
  const sales = financial
    ? await db.order.aggregate({
        where: { ...scope, status: { in: ["Pagado", "Entregado"] } },
        _sum: { cents: true, royalty: true },
        _count: true,
      })
    : null;
  const comments = root
    ? await db.response.findMany({
        where: scope,
        orderBy: [{ approved: "asc" }, { created: "desc" }],
        take: 100,
        include: { work: { select: { title: true } } },
      })
    : [];
  const writers = root
    ? await db.user.findMany({
        where: { role: "ADMIN", password: { not: "disabled" } },
        select: { id: true, email: true, name: true, craft: true },
      })
    : [];
  const pending = financial
    ? await db.order.findMany({
        omit: { paymentRef: true, settlementRef: true },
        take: 100,
        orderBy: { created: "asc" },
        where: { ...scope, status: "Entregado", settled: null },
        include: {
          work: { select: { title: true, author: { select: { name: true } } } },
        },
      })
    : [];
  const month = await db.metric.groupBy({
    by: ["day"],
    where: {
      ...scope,
      day: {
        gte: new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10),
      },
    },
    orderBy: { day: "desc" },
    _sum: { reads: true, downloads: true },
  });
  const series = await db.series.findMany({
    where: { authorId: r.user.id },
    orderBy: { title: "asc" },
  });
  s.json({
    series,
    works,
    orders,
    stats,
    sales,
    comments,
    writers,
    pending,
    month,
  });
});
const editionInfo = {
  select: { authorName: true, biography: true, collection: true },
};
function byline(w) {
  return publicByline(w);
}
app.post("/api/release-due", limit(12), async (r, s) => {
  const secret = env.PUBLICATION_TOKEN;
  check(
    secret && secret.length >= 32,
    503,
    "La programación externa está pendiente de configuración",
  );
  check(
    equalCredential(r.get("authorization") || "", "Bearer " + secret),
    401,
    "Token de programación inválido",
  );
  await releaseDue(db);
  s.json({ ok: true });
});
app.get("/api/session", async (r, s) => {
  if (!r.cookies.visitor)
    s.cookie("visitor", issueVisitor(), { ...cookie, maxAge: 31536000000 });
  s.json({ user: r.user || null });
});
app.post(
  "/api/blog-filter",
  limit(240),
  catalogRoute({ db, check, publicWork, editionInfo, safeUser }),
);
app.get(
  "/api/catalog",
  catalogRoute({ db, check, publicWork, editionInfo, safeUser }),
);
async function published(id) {
  let w = await db.work.findFirst({
    where: { id, ...publicWork },
    include: { edition: editionInfo, author: { select: safeUser } },
  });
  check(w, 404, "Publicación no disponible");
  return byline({ ...w, ...publicText(w) });
}
for (const [name, path] of Object.entries({
  "zip.mjs": "fflate/esm/browser.js",
  "pdf.mjs": "pdfjs-dist/build/pdf.min.mjs",
  "pdf.worker.mjs": "pdfjs-dist/build/pdf.worker.min.mjs",
})) {
  app.get("/vendor/" + name, (_, res) =>
    res.type("application/javascript").sendFile(path, { root: "node_modules" }),
  );
}
const metricDay = () =>
  new Date(Date.now() - 18000000).toISOString().slice(0, 10);
async function metric(workId, key, tx = db, day = metricDay()) {
  await tx.metric.upsert({
    where: { workId_day: { workId, day } },
    create: { workId, day, [key]: 1 },
    update: { [key]: { increment: 1 } },
  });
}
app.post("/api/visit/:id", limit(60), async (r, s) => {
  await published(r.params.id);
  check(r.cookies.visitor);
  const workId = r.params.id,
    day = metricDay();
  const visitor = digest(day + ":" + workId + ":" + r.cookies.visitor);
  await db.$transaction(async (tx) => {
    const inserted = await tx.dailyRead.createMany({
      data: [{ workId, day, visitor }],
      skipDuplicates: true,
    });
    if (inserted.count) await metric(workId, "reads", tx, day);
  });
  s.json({ ok: true });
});
app.post("/api/applause/:id", limit(45), async (r, s) => {
  const workId = r.params.id;
  check(r.cookies.visitor && typeof r.body.on === "boolean");
  await published(workId);
  const visitor = digest(r.cookies.visitor);
  if (r.body.on)
    await db.reaction.upsert({
      where: { workId_visitor: { workId, visitor } },
      create: { workId, visitor },
      update: {},
    });
  else await db.reaction.deleteMany({ where: { workId, visitor } });
  s.json({
    total: await db.reaction.count({ where: { workId } }),
    on: r.body.on,
  });
});
app.post("/api/comments/:id", limit(6), async (r, s) => {
  check(!r.body.website, 400, "No se pudo enviar la opinión");
  const w = await published(r.params.id);
  const contact = r.user ? null : email(r.body.email);
  const signedByOwner =
    r.user &&
    w.penName &&
    (await db.signature.findFirst({
      where: { id: w.signatureId, authorId: r.user.id },
      select: { id: true },
    }));
  const parentId = r.body.parentId || null;
  if (parentId)
    check(
      await db.response.findFirst({
        where: {
          id: field(parentId),
          approved: true,
          workId: w.id,
          parentId: null,
        },
      }),
      400,
    );
  if (r.body.review) check(r.user && !parentId, 403);
  await db.response.create({
    data: {
      workId: w.id,
      readerId: r.user?.id,
      parentId,
      spoiler: !!r.body.spoiler,
      review: !!r.body.review,
      email: contact,
      name:
        (signedByOwner ? w.penName : r.user?.name) ||
        (r.body.name ? field(r.body.name, 60) : "Lector"),
      body: field(r.body.body, 1200),
    },
  });
  s.json({ ok: true });
});
app.post("/api/moderate/:id", admin, async (r, s) => {
  const where = { id: r.params.id };
  check(["approve", "remove"].includes(r.body.action));
  if (r.body.action === "approve")
    await db.$transaction(async (tx) => {
      const response = await tx.response.findUniqueOrThrow({
        where,
        include: {
          parent: { select: { readerId: true } },
          work: { select: { title: true, authorId: true } },
        },
      });
      const change = await tx.response.updateMany({
        where: { ...where, approved: false },
        data: { approved: true },
      });
      if (change.count)
        await alertUsers(
          tx,
          response.workId,
          [
            response.readerId,
            response.work.authorId,
            response.parent?.readerId,
          ],
          "Respuesta publicada · " + response.work.title,
        );
    });
  else await db.response.delete({ where });
  s.json({ ok: true });
});
app.post("/api/settle/:id", admin, async (r, s) => {
  const royalty = r.body.cents;
  check(Number.isSafeInteger(royalty) && royalty >= 0);
  const done = await db.order.updateMany({
    where: {
      id: r.params.id,
      status: "Entregado",
      settled: null,
      cents: { gte: royalty },
    },
    data: {
      royalty,
      settled: new Date(),
      settlementRef: r.body.reference ? field(r.body.reference, 90) : null,
    },
  });
  check(done.count, 409, "Verifica el importe y el estado del pedido");
  s.json({ ok: true });
});
app.post("/api/reset/:id", admin, limit(12), async (r, s) => {
  const id = r.params.id;
  check(
    await db.user.findFirst({
      where: { id, role: "ADMIN", password: { not: "disabled" } },
    }),
    403,
  );
  const temporary = token().slice(0, 24);
  await db.$transaction([
    db.user.update({
      where: { id },
      data: {
        password: await hash(temporary),
        backup: null,
        resetUntil: null,
        resetDigest: null,
      },
    }),
    db.session.deleteMany({ where: { userId: id } }),
  ]);
  s.json({ temporary });
});
const thumbnail = (src) =>
  src.replace(
    /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?![a-z]{1,3}_[^/]+\/)/,
    "$1c_limit,w_520,q_auto,f_auto/",
  );
const fixedModified = statSync("template.html").mtime.toISOString();
app.get(
  [
    "/",
    "/catalogo",
    "/blog",
    "/autores",
    "/obra/:id",
    "/autor/:author",
    "/sitemap.xml",
    "/feed.xml",
  ],
  cachedPage,
);
app.get("/sitemap.xml", async (r, s) => {
  const list = await db.work.findMany({
    where: publicWork,
    select: { id: true, authorId: true, signatureId: true, updated: true },
    orderBy: [{ updated: "desc" }, { id: "asc" }],
    take: 50000,
  });
  const fixed = [
    "/",
    "/catalogo",
    "/blog",
    ...Object.keys(publicPages),
    "/privacidad",
    "/terminos",
    "/cookies",
  ];
  sendPage(
    s.type("application/xml"),
    sitemapXML(
      sitemapEntries(
        list.map((w) => ({ ...w, authorId: w.signatureId || w.authorId })),
        fixed,
        fixedModified,
      ),
      base,
      escape,
    ),
  );
});
app.get("/robots.txt", (r, s) =>
  s
    .type("text")
    .send("User-agent: *\nDisallow: /api/\nSitemap: " + base + "/sitemap.xml"),
);
app.get("/api/read/:id", async (r, s) => {
  const w = await published(r.params.id);
  const responses = await db.response.findMany({
    where: { workId: w.id, approved: true, parentId: null },
    select: {
      id: true,
      created: true,
      body: true,
      name: true,
      review: true,
      spoiler: true,
      parentId: true,
      children: {
        where: { approved: true },
        orderBy: { created: "asc" },
        take: 50,
        select: {
          id: true,
          created: true,
          body: true,
          name: true,
          spoiler: true,
          parentId: true,
        },
      },
    },
    orderBy: { created: "desc" },
    take: 100,
  });
  const applauded = !!(await db.reaction.findUnique({
    where: {
      workId_visitor: {
        workId: w.id,
        visitor: digest(r.cookies.visitor || ""),
      },
    },
  }));
  const refs = w.articleHtml?.includes('data-block="book"')
    ? [
        ...new Set(
          Array.from(
            w.articleHtml.matchAll(/href="\/obra\/([a-z0-9_-]+)"/gi),
            (m) => m[1],
          ),
        ),
      ].slice(0, 50)
    : [];
  const linkedBooks = refs.length
    ? (
        await db.work.findMany({
          where: { ...publicWork, kind: "Libro", id: { in: refs } },
          select: {
            id: true,
            kind: true,
            title: true,
            cover: true,
            coverAlt: true,
            cents: true,
            penName: true,
            signatureId: true,
            author: { select: { name: true } },
            edition: { select: { authorName: true } },
          },
        })
      ).map((row) => {
        const { id, kind, title, cover, coverAlt, cents, author } = byline(row);
        return {
          id,
          kind,
          title,
          cover,
          coverAlt,
          cents,
          author: { name: author.name },
        };
      })
    : [];
  s.json({
    ...readingFields(w),
    ...(linkedBooks.length ? { linkedBooks } : {}),
    responses: responses.flatMap(({ children, ...row }) => [row, ...children]),
    applauded,
  });
});
app.get("/api/epub/:id", limit(15), async (r, s) => {
  const w = await published(r.params.id);
  check(!w.cents, 403);
  if (w.edition) return s.redirect("/api/edition-file/" + w.id + "/epub");
  const book = await files.get(
    JSON.stringify(["epub", w.id, w.updated, w.author.name, w.author.bio]),
    () =>
      editionEPUB(
        {
          work: w,
          authorName: w.author.name,
          biography: w.author.bio,
          collection: w.kind === "Libro" ? "originales" : "breves",
          manuscript: w.content,
          updated: w.updated,
        },
        base + "/obra/" + w.id,
      ),
  );
  await metric(w.id, "downloads");
  s.attachment(w.id + ".epub")
    .type("application/epub+zip")
    .send(book);
});
app.get("/api/pdf/:id", limit(20), async (r, s) => {
  let w = await published(r.params.id);
  check(!w.cents, 403);
  if (w.edition) {
    const e = await db.edition.findUnique({
      where: { workId: w.id },
      include: { work: true },
    });
    check(
      e?.stage === "LIVE" && e.work.state === "PUBLISHED" && !e.work.cents,
      403,
    );
    const pdf = await files.get(editionFileKey(e, "pdf", base), () =>
      editionPDF(e, base + "/obra/" + w.id),
    );
    await metric(w.id, "downloads");
    return s
      .attachment(w.id + ".pdf")
      .type("pdf")
      .send(pdf);
  }
  const file = await files.get(
    JSON.stringify(["pdf", w.id, w.updated, w.author.name]),
    () =>
      new Promise((resolve, reject) => {
        let doc = new PDF({ size: "A4", margin: 56 });
        const chunks = [];
        doc.on("data", (chunk) => chunks.push(chunk));
        doc.on("error", reject);
        doc.on("end", () => resolve(Buffer.concat(chunks)));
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
          .fontSize(11)
          .text(
            [w.coverCaption, w.coverCredit ? "Portada · " + w.coverCredit : ""]
              .filter(Boolean)
              .join(" — "),
          )
          .moveDown()
          .fontSize(14)
          .text(
            w.content
              .replaceAll("\n---\n", "\n\n")
              .replace(/^## /gm, "")
              .replace(/\*\*([^*\n]+)\*\*/g, "$1")
              .replace(/\*([^*\n]+)\*/g, "$1"),
            { lineGap: 5 },
          );
        doc.end();
      }),
  );
  await metric(w.id, "downloads");
  s.attachment(w.id + ".pdf")
    .type("pdf")
    .send(file);
});
app.post("/api/vote/:id", limit(35), async (r, s) => {
  let visitor = digest(r.cookies.visitor || ""),
    stars = r.body.stars,
    workId = r.params.id;
  check(
    r.cookies.visitor && Number.isInteger(stars) && stars >= 1 && stars <= 5,
  );
  await published(workId);
  const day = new Date(Date.now() - 18000000).toISOString().slice(0, 10);
  const ipHash = voteIP(r.ip, day);
  await db.$transaction(async (tx) => {
    // Serializa la admisión de navegadores por IP, obra y día.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${day + ipHash + workId})::bigint)`;
    const where = { day, ipHash, workId };
    const current = await tx.voteOrigin.count({ where: { ...where, visitor } });
    if (!current) {
      check(
        (await tx.voteOrigin.count({ where })) < 5,
        429,
        "Esta conexión alcanzó el límite diario de cinco navegadores para esta obra.",
      );
      await tx.voteOrigin.create({ data: { ...where, visitor } });
    }
    await tx.rating.upsert({
      where: { workId_visitor: { workId, visitor } },
      create: { workId, visitor, stars },
      update: { stars },
    });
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
  const campaign = await campaignFor(db, w.id, r.body?.campaign);
  const reserved = preorder(w);
  const deal = await db.agreement.findUnique({ where: { workId: w.id } });
  if (!r.cookies.visitor) {
    r.cookies.visitor = issueVisitor();
    s.cookie("visitor", r.cookies.visitor, { ...cookie, maxAge: 31536000000 });
  }
  const requestKey = digest(
    r.cookies.visitor + "|" + w.id + "|" + Math.floor(Date.now() / 3600000),
  );
  let o = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${requestKey})::bigint)`;
    const previous = await tx.order.findUnique({ where: { requestKey } });
    if (previous) return previous;
    return tx.order.create({
      data: {
        requestKey,
        workId: w.id,
        cents: w.cents,
        campaign,
        preorder: reserved,
        titleSnapshot: w.title,
        authorSnapshot: w.author.name,
        rateBps: deal?.rateBps,
      },
    });
  });
  s.json({
    url:
      "https://wa.me/" +
      env.WHATSAPP_NUMBER +
      "?text=" +
      encodeURIComponent(
        (reserved
          ? "Hola, quiero reservar en preventa «"
          : "Hola, quiero comprar «") +
          o.titleSnapshot +
          "» de " +
          o.authorSnapshot +
          " en PDF y EPUB por S/ " +
          (o.cents / 100).toFixed(2) +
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
        data: {
          status,
          ...(status === "Pagado"
            ? {
                paidAt: new Date(),
                paymentRef: r.body.reference
                  ? field(r.body.reference, 90).toUpperCase()
                  : null,
              }
            : status === "Entregado"
              ? { deliveredAt: new Date() }
              : { cancelledAt: new Date() }),
        },
      })
    ).count,
    409,
  );
  s.json({ ok: true });
});
const template = assetTemplate(readFileSync("template.html", "utf8"));
const escape = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
legalRoutes({ app, template, base, escape });
app.get("/feed.xml", async (_, s) => {
  const works = await db.work.findMany({
    where: publicWork,
    orderBy: { created: "desc" },
    take: 30,
    select: {
      id: true,
      title: true,
      summary: true,
      created: true,
      genre: true,
    },
  });
  sendPage(
    s.type("application/rss+xml"),
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>No Para Todos</title><language>es-PE</language><link>${escape(base)}/</link><description>Novedades de la editorial independiente peruana</description>${works
      .map((w) => {
        const link = escape(base + "/obra/" + w.id);
        return `<item><title>${escape(w.title)}</title><link>${link}</link><guid>${link}</guid><category>${escape(w.genre)}</category><description>${escape(w.summary)}</description><pubDate>${w.created.toUTCString()}</pubDate></item>`;
      })
      .join("")}</channel></rss>`,
  );
});
app.get("/revista", (r, s) =>
  s.redirect(301, "/blog" + r.originalUrl.slice(r.path.length)),
);
app.get(
  [
    "/",
    "/catalogo",
    "/blog",
    ...Object.keys(publicPages),
    "/autor/:author",
    "/obra/:id",
  ],
  async (r, s) => {
    if (r.path !== "/" && r.path.endsWith("/"))
      return s.redirect(301, base + r.path.replace(/\/+$/, ""));
    const paginated =
      !!r.params.author || ["/catalogo", "/revista", "/blog"].includes(r.path);
    const page = paginated ? Number(r.query.pagina || 1) : 1;
    check(
      Number.isSafeInteger(page) && page > 0 && page <= 100000,
      400,
      "Página no válida",
    );
    const canonicalPath =
      (r.path === "/revista" ? "/blog" : r.path) +
      (paginated && page > 1 ? "?pagina=" + page : "");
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
    const authorScope = r.params.author
      ? publicAuthorWhere(r.params.author)
      : null;
    const representative = authorScope
      ? await db.work.findFirst({
          where: { ...publicWork, ...authorScope },
          omit: { content: true, articleHtml: true, sampleText: true },
          include: { author: { select: safeUser }, edition: editionInfo },
          orderBy: [{ featured: "desc" }, { created: "desc" }, { id: "asc" }],
        })
      : null;
    const author = representative ? byline(representative).author : null;
    if (r.params.author) check(author, 404, "Autor no disponible");
    const fixed = publicPages[r.path];
    const pageTitle = fixed
      ? fixed.title + " · No Para Todos"
      : author
        ? author.name + " · No Para Todos"
        : w
          ? w.title + " · No Para Todos"
          : r.path === "/catalogo"
            ? "Catálogo de libros y lecturas · No Para Todos"
            : ["/revista", "/blog"].includes(r.path)
              ? "Blog · No Para Todos"
              : "No Para Todos — Editorial independiente";
    const description =
      fixed?.description ||
      author?.bio ||
      (w
        ? w.summary
        : "Libros, columnas de opinión y panfletos de autores independientes.");
    if (!w)
      Object.assign(meta, {
        title: pageTitle,
        description,
        type: "website",
        url: base + canonicalPath,
        image: new URL(
          author?.banner || author?.photo || "/revista0.webp",
          base,
        ).href,
      });
    const entries = w
      ? []
      : await db.work.findMany({
          where: {
            ...publicWork,
            ...(author
              ? authorScope
              : ["/revista", "/blog"].includes(r.path)
                ? { kind: { not: "Libro" } }
                : r.path === "/catalogo"
                  ? { kind: "Libro" }
                  : {}),
          },
          take: paginated ? 13 : r.path === "/" ? 12 : 60,
          skip: paginated ? (page - 1) * 12 : 0,
          orderBy: [
            ...(author ? [{ featured: "desc" }] : []),
            { created: "desc" },
            { id: "asc" },
          ],
          select: {
            id: true,
            title: true,
            cover: true,
            coverAlt: true,
            summary: true,
            authorId: true,
            penName: true,
            signatureId: true,
            author: { select: { name: true } },
            edition: { select: { authorName: true } },
          },
        });
    if (paginated && page > 1)
      check(entries.length, 404, "Página no encontrada");
    const next = paginated && entries.length > 12;
    if (next) entries.pop();
    const pagination = paginated
      ? '<nav aria-label="Páginas">' +
        (page > 1
          ? '<a rel="prev" href="' +
            r.path +
            "?pagina=" +
            (page - 1) +
            '">← Anterior</a>'
          : "") +
        " <span>Página " +
        page +
        "</span> " +
        (next
          ? '<a rel="next" href="' +
            r.path +
            "?pagina=" +
            (page + 1) +
            '">Siguiente →</a>'
          : "") +
        "</nav>"
      : "";
    let fallback = `<section class="wrap"><a href="/">Inicio</a> · <a href="/catalogo">Catálogo</a> · <a href="/blog">Blog</a>
 <h1>${escape(w?.title || author?.name || pageTitle)}</h1>
 ${w ? `<a href="/autor/${w.authorId}">${escape(w.author.name)}</a>` : ""}
 <p>${escape(description)}</p>
 ${w ? (w.cents ? "" : `<article style="white-space:pre-wrap">${escape(w.content)}</article>`) : `<ul>${entries.map((x) => `<li><article><a href="/obra/${x.id}"><img loading="lazy" width="120" style="aspect-ratio:auto 2/3" src="${escape(thumbnail(x.cover))}" alt="${escape(x.coverAlt || x.title)}"><h2>${escape(x.title)}</h2></a><a href="/autor/${x.signatureId || x.authorId}">${escape(x.penName || x.edition?.authorName || x.author.name)}</a><p>${escape(x.summary)}</p></article></li>`).join("")}</ul>`}
 ${pagination}</section>`;

    if (fixed) {
      let body = fixed.body;
      if (r.path === "/autores") {
        // El Map anterior ordenaba por la última obra y conservaba el nombre de la primera.
        const names = [];
        const batch = 500;
        for (;;) {
          const rows = await db.$queryRaw`
            SELECT DISTINCT ON (voice, latest) voice, name, latest FROM (
              SELECT COALESCE(NULLIF(w."signatureId", ''), w."authorId") AS voice,
                     COALESCE(NULLIF(w."penName", ''), NULLIF(e."authorName", ''), u.name) AS name,
                     max(w.created) OVER (PARTITION BY COALESCE(NULLIF(w."signatureId", ''), w."authorId")) AS latest,
                     w.created, w.id
              FROM "Work" w JOIN "User" u ON u.id = w."authorId"
              LEFT JOIN "Edition" e ON e."workId" = w.id
              WHERE w.state = 'PUBLISHED'
            ) voices
            ORDER BY latest DESC, voice, created, id
            LIMIT ${batch} OFFSET ${names.length}`;
          for (const row of rows) names.push([row.voice, row.name]);
          if (rows.length < batch) break;
        }
        body +=
          "<ul>" +
          [...names]
            .map(
              ([id, name]) =>
                '<li><a href="/autor/' + id + '">' + escape(name) + "</a></li>",
            )
            .join("") +
          "</ul>";
      }
      if (r.path === "/convocatorias") {
        const calls = await db.openCall.findMany({
          where: { closed: false },
          select: { id: true, title: true, rules: true, deadline: true },
          orderBy: { deadline: "asc" },
        });
        body +=
          calls
            .map(
              (c) =>
                "<article><h2>" +
                escape(c.title) +
                "</h2><p>" +
                escape(c.rules) +
                '</p><a href="/convocatorias">Consultar y participar</a></article>',
            )
            .join("") || "<p>No hay convocatorias abiertas.</p>";
      }
      fallback =
        '<section class="wrap"><h1>' +
        escape(fixed.title) +
        "</h1>" +
        body +
        "</section>";
    }
    const publisher = {
      "@type": "Organization",
      name: "Editorial No Para Todos",
      url: base + "/",
    };
    const schema = JSON.stringify({
      "@context": "https://schema.org",
      url: meta.url,
      description,
      image: meta.image,
      inLanguage: "es-PE",
      publisher,
      ...(w
        ? {
            "@type": w.kind === "Libro" ? "Book" : "Article",
            name: w.title,
            headline: w.title,
            author: {
              "@type": "Person",
              name: w.author.name,
              url: base + "/autor/" + w.authorId,
            },
            datePublished: w.created,
            dateModified: w.updated,
            genre: w.genre,
            isAccessibleForFree: !w.cents,
            ...(w.cents
              ? {
                  offers: {
                    "@type": "Offer",
                    priceCurrency: "PEN",
                    price: (w.cents / 100).toFixed(2),
                    url: meta.url,
                  },
                }
              : {}),
          }
        : author
          ? {
              "@type": "ProfilePage",
              name: author.name,
              mainEntity: {
                "@type": "Person",
                name: author.name,
                description: author.bio,
              },
            }
          : {
              "@type": r.path === "/" ? "WebSite" : "CollectionPage",
              name: pageTitle,
              mainEntity: {
                "@type": "ItemList",
                itemListElement: entries.map((x, i) => ({
                  "@type": "ListItem",
                  position: i + 1,
                  name: x.title,
                  url: base + "/obra/" + x.id,
                })),
              },
            }),
    }).replaceAll("<", "\\u003c");
    if (w) meta["image:alt"] = w.coverAlt || "Portada de " + w.title;
    meta.locale = "es_PE";
    meta.site_name = "Editorial No Para Todos";
    const shortDescription = descriptionText(description);
    meta.description = shortDescription;
    const head =
      (w
        ? `<meta name="twitter:image:alt" content="${escape(meta["image:alt"])}">`
        : "") +
      `<link rel="alternate" type="application/rss+xml" title="Novedades" href="${escape(base)}/feed.xml"><meta name="twitter:description" content="${escape(shortDescription)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${escape(meta.image)}"><meta name="twitter:title" content="${escape(pageTitle)}">` +
      (schema
        ? '<script type="application/ld+json">' + schema + "</script>"
        : "") +
      '<link rel="canonical" href="' +
      escape(base + canonicalPath) +
      '"><meta name="description" content="' +
      escape(shortDescription) +
      '">';
    sendPage(
      s,
      template
        .replace(
          "<title>No Para Todos — Editorial independiente</title>",
          () => head + "<title>" + escape(pageTitle) + "</title>",
        )
        .replace(
          /<main[^>]*>.*?<\/main>/s,
          () => '<main id="contenido" tabindex="-1">' + fallback + "</main>",
        )
        .replace(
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
  },
);
function notFound(r, s) {
  if (r.path === "/api" || r.path.startsWith("/api/"))
    return s.status(404).json({ error: "Ruta no encontrada" });
  return staticPage(
    template,
    {
      title: "Página no encontrada",
      body: '<p>La dirección no existe o la publicación ya no está disponible.</p><nav aria-label="Volver a la editorial"><a href="/">Inicio</a><a href="/catalogo">Catálogo</a><a href="/blog">Blog</a><a href="/autores">Autores</a></nav>',
      path: r.path,
      base,
      escape,
      status: 404,
    },
    s,
  );
}
app.use((r, s) => notFound(r, s));
app.use((err, r, s, next) => {
  if (err.codeHttp === 404 && !r.path.startsWith("/api/"))
    return notFound(r, s);

  if (s.headersSent) return next(err);
  if (err.code === "P2002" && String(err.meta?.target).includes("paymentRef"))
    return s
      .status(409)
      .json({ error: "Esa referencia ya corresponde a otro pago." });
  if (err.code === "P2002" && String(err.meta?.target).includes("episode"))
    return s.status(422).json({
      error: "Esa entrega ya existe. Elige otro número de entrega o temporada.",
    });
  let code =
    (err.status === 413 ? 413 : null) ||
    err.codeHttp ||
    (err.code === "P2002"
      ? 409
      : err instanceof multer.MulterError || err.status === 400
        ? 400
        : 500);
  if (code >= 500) void captureError(err);
  s.status(code).json({
    error:
      code === 413
        ? "Solicitud demasiado grande"
        : err.codeHttp
          ? err.message
          : code === 409
            ? "Registro duplicado"
            : "No se pudo procesar la solicitud",
  });
});
let releaseTimer,
  generation = 0;
async function planReleases() {
  const current = ++generation;
  clearTimeout(releaseTimer);
  let delay = 0;
  try {
    await releaseDue(db);
    const next = await db.work.findFirst({
      where: { state: "REVIEW", scheduled: { not: null } },
      orderBy: { scheduled: "asc" },
      select: { scheduled: true },
    });
    if (!next) return;
    delay = Math.max(250, Math.min(2147483647, +next.scheduled - Date.now()));
  } catch (err) {
    delay = 60000;
    void captureError(err);
  } finally {
    if (current === generation && delay)
      releaseTimer = setTimeout(planReleases, delay).unref();
  }
}
if (import.meta.main) {
  await init();
  await planReleases();
  await cleanExpiredSessions(db);
  const sessionTimer = setInterval(
    () => cleanExpiredSessions(db).catch((err) => void captureError(err)),
    3600000,
  ).unref();
  const server = app.listen(Number(env.PORT || 3000), "0.0.0.0");
  installShutdown(server, db, () => {
    generation++;
    clearTimeout(releaseTimer);
    clearInterval(sessionTimer);
  });
}
