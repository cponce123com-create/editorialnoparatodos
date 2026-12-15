import { createHash } from "node:crypto";
import { cleanArticle, plainArticle, allowedImage } from "./article.js";
import { signatureId } from "./blog.js";

const sha = (data) => createHash("sha256").update(data).digest("hex");
const invalid = (message, status = 400) =>
  Object.assign(Error(message), { codeHttp: status });
export async function downloadMedium(src, request = fetch) {
  let url;
  try {
    url = new URL(src);
  } catch {
    throw invalid("Dirección de imagen inválida");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    !/^(?:(?:miro|cdn-images-\d+)\.medium\.com|substackcdn\.com|substack-post-media\.s3\.amazonaws\.com|[a-z0-9-]+\.files\.wordpress\.com|i[0-3]\.wp\.com)$/.test(
      url.hostname,
    )
  )
    throw invalid("Servidor de imagen no admitido. Adjunta una copia local.");
  for (let i = 0; i < 2; i++) {
    try {
      const r = await request(url, {
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      if (
        !r.ok ||
        !/^image\/(png|jpeg|webp)(;|$)/i.test(
          r.headers.get("content-type") || "",
        ) ||
        Number(r.headers.get("content-length")) > 5000000
      ) {
        await r.body?.cancel();
        if (r.status >= 500) throw Error();
        throw invalid("Imagen no disponible, incompatible o mayor de 5 MB");
      }
      let size = 0;
      const chunks = [];
      for await (const chunk of r.body) {
        size += chunk.length;
        if (size > 5000000) throw invalid("Imagen mayor de 5 MB");
        chunks.push(chunk);
      }
      return Buffer.concat(chunks);
    } catch (error) {
      if (error.codeHttp) throw error;
      if (i) throw invalid("No se pudo descargar la imagen", 502);
    }
  }
}
export function mediumRoutes({
  app,
  db,
  editorial,
  check,
  limit,
  field,
  upload,
  image,
}) {
  const key = (v) => {
    check(typeof v === "string" && /^[a-f0-9]{64}$/.test(v));
    return v;
  };
  const kinds = [
    "Opinión",
    "Panfleto",
    "Ensayo",
    "Relato",
    "Poema",
    "Capítulo",
  ];
  const jobKey = (ownerId, archive) => ({
    ownerId_archive: { ownerId, archive: key(archive) },
  });
  const path = "/api/medium";
  app.get(path + "/recent", editorial, limit(100), async (r, s) => {
    s.json(
      await db.importItem.findMany({
        where: { ownerId: r.user.id },
        orderBy: [{ importedAt: "desc" }, { workId: "asc" }],
        take: 12,
        select: {
          originalDate: true,
          originalUrl: true,
          importedAt: true,
          warnings: true,
          work: { select: { id: true, title: true, state: true } },
        },
      }),
    );
  });
  app.post(path + "/inspect", editorial, limit(80), async (r, s) => {
    const ownerId = r.user.id,
      { archive, sources } = r.body;
    check(Array.isArray(sources) && sources.length <= 250);
    const [job, items] = await Promise.all([
      db.importJob.findUnique({
        where: jobKey(ownerId, archive),
        select: { selection: true },
      }),
      db.importItem.findMany({
        where: { ownerId, source: { in: sources.map(key) } },
        select: {
          source: true,
          workId: true,
          warnings: true,
          work: { select: { state: true } },
        },
      }),
    ]);
    s.json({ selection: job?.selection, items });
  });
  app.post(path + "/start", editorial, limit(60), async (r, s) => {
    const ownerId = r.user.id,
      { archive, selection } = r.body;
    check(
      Array.isArray(selection) &&
        selection.length > 0 &&
        selection.length <= 250,
    );
    const choices = selection.map((x) => {
      check(x && kinds.includes(x.kind));
      return {
        source: key(x.source),
        kind: x.kind,
        genre: field(x.genre),
        penName: x.kind === "Panfleto" && x.penName ? field(x.penName, 60) : "",
        tags: typeof x.tags === "string" ? x.tags.slice(0, 300) : "",
        date: !!x.date,
        cover: !!x.cover,
        skip: !!x.skip,
      };
    });
    const job = await db.importJob.upsert({
      where: jobKey(ownerId, archive),
      create: { ownerId, archive, selection: choices },
      update: { selection: choices, revision: { increment: 1 } },
      select: { revision: true },
    });
    s.json({ revision: job.revision });
  });
  app.post(path + "/asset", editorial, limit(300), upload, async (r, s) => {
    const ownerId = r.user.id;
    const job = await db.importJob.findUnique({
      where: jobKey(ownerId, r.body.archive),
      select: { id: true },
    });
    check(job, 404);
    const buffer =
      r.file?.buffer || (await downloadMedium(field(r.body.url, 2048)));
    const digest = sha(buffer),
      where = { ownerId_digest: { ownerId, digest } };
    const old = await db.importAsset.findUnique({ where });
    if (old) return s.json({ url: old.url, reused: true });
    const url = await image({ buffer }, "medium-" + sha(ownerId + digest));
    check(allowedImage(url), 502, "Cloudinary no devolvió una imagen válida");
    const asset = await db.importAsset.upsert({
      where,
      create: { ownerId, digest, url },
      update: {},
    });
    s.json({ url: asset.url, reused: false });
  });
  app.post(path + "/draft", editorial, limit(300), async (r, s) => {
    const ownerId = r.user.id,
      b = r.body,
      source = key(b.source),
      archive = key(b.archive);
    const where = { ownerId_source: { ownerId, source } };
    const prior = await db.importItem.findUnique({ where });
    if (prior) return s.json({ id: prior.workId, duplicate: true });
    const job = await db.importJob.findUnique({
      where: jobKey(ownerId, archive),
    });
    check(job, 404);
    check(
      job.revision === b.revision,
      409,
      "La selección cambió en otra pestaña. Vuelve a elegir el archivo para revisar las opciones.",
    );
    const choice = job.selection.find((x) => x.source === source);
    check(choice, 404, "Selecciona el artículo antes de importarlo");
    const { kind, genre, penName } = choice;
    const html = cleanArticle(field(b.html, 200000)),
      content = plainArticle(html);
    check(
      content.trim() && content.length <= 80000 && html.length <= 200000,
      400,
      "Revisa el contenido. Máximo 80.000 caracteres de texto.",
    );
    const originalDate = b.originalDate ? new Date(b.originalDate) : null;
    check(!originalDate || Number.isFinite(+originalDate));
    const originalUrl = b.originalUrl ? field(b.originalUrl, 2048) : "";
    check(
      !originalUrl ||
        (/^https:\/\//i.test(originalUrl) && URL.canParse(originalUrl)),
    );
    const warnings = Array.isArray(b.warnings)
      ? b.warnings.slice(0, 50).map((t) => field(t, 250))
      : [];
    const cover = choice.cover && b.cover ? field(b.cover, 2048) : "";
    if (cover)
      check(
        allowedImage(cover) &&
          (await db.importAsset.findFirst({ where: { ownerId, url: cover } })),
      );
    const meta = (v, n) => (cover && v ? field(v, n) : "");
    const data = {
      authorId: ownerId,
      kind,
      genre,
      penName,
      title: field(b.title),
      summary: b.summary ? field(b.summary, 1500) : "",
      content,
      articleHtml: html,
      cents: 0,
      state: "DRAFT",
      cover: cover || "/hills.webp",
      coverCredit: meta(b.credit, 180),
      coverCaption: meta(b.caption, 300),
      coverAlt: meta(b.alt, 300),
      minutes: Math.ceil(content.trim().split(/\s+/).length / 210),
      tags: [
        ...new Set(
          choice.tags
            .split(",")
            .map((x) => x.trim().slice(0, 40))
            .filter(Boolean),
        ),
      ].slice(0, 10),
      created:
        choice.date && originalDate && originalDate <= new Date()
          ? originalDate
          : undefined,
    };
    try {
      const id = await db.$transaction(async (tx) => {
        const signature = await signatureId(tx, ownerId, penName);
        const work = await tx.work.create({
          data: { ...data, signatureId: signature },
          select: { id: true },
        });
        await tx.importItem.create({
          data: {
            ownerId,
            source,
            archive,
            workId: work.id,
            originalUrl,
            originalDate,
            warnings,
          },
        });
        return work.id;
      });
      s.json({ id });
    } catch (error) {
      if (error.code !== "P2002") throw error;
      const saved = await db.importItem.findUnique({ where });
      if (!saved) throw error;
      s.json({ id: saved.workId, duplicate: true });
    }
  });
}
