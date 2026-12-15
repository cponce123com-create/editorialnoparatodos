import { invalidatePages } from "./public-cache.js";
import { parseUpdated } from "./dates.js";
import { onPublication, alertUsers } from "./readers.js";
export const order = [{ season: "asc" }, { episode: "asc" }];
function snapshot(w) {
  const {
    title,
    genre,
    summary,
    content,
    sampleText,
    articleHtml,
    penName,
    signatureId,
    cover,
    coverAlt,
    coverCaption,
    coverCredit,
    gallery,
    kind,
    cents,
    minutes,
    seriesId,
    season,
    episode,
  } = w;
  return {
    title,
    genre,
    summary,
    content,
    sampleText,
    articleHtml,
    penName: penName || "",
    signatureId: signatureId || "",
    cover,
    coverAlt,
    coverCaption,
    coverCredit,
    gallery,
    kind,
    cents,
    minutes,
    seriesId,
    season,
    episode,
  };
}
export async function remember(tx, w) {
  await tx.revision.create({ data: { workId: w.id, snapshot: snapshot(w) } });
  const old = await tx.revision.findMany({
    where: { workId: w.id },
    orderBy: { created: "desc" },
    skip: 30,
    select: { id: true },
  });
  if (old.length)
    await tx.revision.deleteMany({
      where: { id: { in: old.map((x) => x.id) } },
    });
}
export async function releaseDue(db) {
  const where = { state: "REVIEW", scheduled: { lte: new Date() } };
  const due = await db.work.findMany({
    where,
    include: { author: { select: { name: true } } },
    take: 25,
  });
  for (const w of due)
    await db.$transaction(async (tx) => {
      const result = await tx.work.updateMany({
        where: { ...where, id: w.id, updated: w.updated },
        data: { state: "PUBLISHED", scheduled: null, created: new Date() },
      });
      if (result.count) await onPublication(tx, w);
    });
  if (due.length) invalidatePages();
}
export function publishing({
  app,
  db,
  editorial,
  limit,
  field,
  check,
  token,
  digest,
  signed,
}) {
  async function access(r, owner = false) {
    const work = await db.work.findFirst({
      where: {
        id: r.params.id,
        ...(owner || r.user.role !== "SUPERADMIN"
          ? { authorId: r.user.id }
          : {}),
      },
    });
    check(work, 404, "Obra no disponible");
    return work;
  }
  app.get("/api/history/:id", editorial, async (r, s) => {
    const w = await access(r);
    const versions = await db.revision.findMany({
      where: { workId: w.id },
      orderBy: { created: "desc" },
      select: { id: true, created: true },
    });
    s.json({ versions });
  });
  app.get("/api/history/:id/:version", editorial, async (r, s) => {
    const w = await access(r);
    const row = await db.revision.findFirst({
      where: { workId: w.id, id: r.params.version },
    });
    check(row, 404);
    s.json(row.snapshot);
  });
  app.post("/api/restore/:id", editorial, async (r, s) => {
    const w = await access(r, true);
    const row = await db.revision.findFirst({
      where: { workId: w.id, id: field(r.body.version) },
    });
    check(row, 404);
    await db.$transaction(async (tx) => {
      const res = await tx.work.updateMany({
        where: {
          id: w.id,
          state: "DRAFT",
          updated: parseUpdated(r.body.updated),
        },
        data: {
          ...row.snapshot,
          sampleText: row.snapshot.sampleText || "",
          updated: new Date(Math.max(Date.now(), +w.updated + 1)),
        },
      });
      check(res.count, 409, "Actualiza el borrador antes de restaurar");
      await remember(tx, w);
    });
    s.json({ ok: true });
  });
  app.post("/api/preview/:id", editorial, limit(30), async (r, s) => {
    const w = await access(r, true);
    if (r.body.revoke) {
      await db.preview.deleteMany({ where: { workId: w.id } });
      return s.json({ ok: true });
    }
    check(["DRAFT", "REVIEW"].includes(w.state));
    const key = token();
    const data = {
      hash: digest(key),
      expires: new Date(Date.now() + 7 * 86400000),
      snapshot: snapshot(w),
    };
    await db.preview.upsert({
      where: { workId: w.id },
      create: { workId: w.id, ...data },
      update: data,
    });
    s.json({ key });
  });
  app.post("/api/preview-open", limit(50), async (r, s) => {
    const row = await db.preview.findFirst({
      where: {
        hash: digest(field(r.body.key)),
        expires: { gt: new Date() },
        work: { state: { in: ["DRAFT", "REVIEW"] } },
      },
    });
    check(row, 404, "Enlace vencido o revocado");
    const { signatureId, seriesId, ...preview } = row.snapshot;
    s.json(preview);
  });
  app.get("/api/notes/:id", editorial, async (r, s) => {
    const w = await access(r);
    s.json(
      await db.editorialNote.findMany({
        where: { workId: w.id },
        orderBy: { created: "asc" },
      }),
    );
  });
  app.post("/api/notes/:id", editorial, limit(60), async (r, s) => {
    const w = await access(r),
      workId = w.id;
    if (r.body.id) {
      const change = await db.editorialNote.updateMany({
        where: { workId, id: field(r.body.id) },
        data: { done: !!r.body.done },
      });
      check(change.count, 404);
    } else {
      const quote = field(r.body.quote, 800);
      check(
        w.content.replace(/\s+/g, " ").includes(quote.replace(/\s+/g, " ")),
        400,
        "Selecciona un fragmento del texto guardado",
      );
      await db.editorialNote.create({
        data: {
          workId,
          name: r.user.name,
          quote,
          body: field(r.body.body, 1500),
        },
      });
    }
    s.json({ ok: true });
  });
  app.post("/api/series", editorial, limit(30), async (r, s) => {
    s.json(
      await db.series.create({
        data: { authorId: r.user.id, title: field(r.body.title) },
      }),
    );
  });
  app.get("/api/series/:id", async (r, s) => {
    const series = await db.series.findUnique({
      where: { id: r.params.id },
      include: {
        works: {
          where: { state: "PUBLISHED", penName: "" },
          select: { id: true },
          orderBy: order,
        },
      },
    });
    check(series?.works.length, 404);
    const upcoming = await db.work.findMany({
      where: {
        seriesId: series.id,
        penName: "",
        state: "REVIEW",
        scheduled: { not: null },
      },
      select: { season: true, episode: true, scheduled: true },
      orderBy: order,
    });
    s.json({
      id: series.id,
      title: series.title,
      works: series.works,
      upcoming,
    });
  });
  app.post("/api/compile/:id", editorial, limit(12), async (r, s) => {
    const series = await db.series.findFirst({
      where: { id: r.params.id, authorId: r.user.id },
      include: {
        works: { where: { state: "PUBLISHED", penName: "" }, orderBy: order },
      },
    });
    check(series?.works.length, 400, "Publica al menos una entrega");
    const first = series.works[0];
    const content = series.works
      .map(
        (w) =>
          "## " +
          w.season +
          "." +
          w.episode +
          " · " +
          w.title +
          "\n\n" +
          w.content,
      )
      .join("\n\n---\n\n");
    check(
      content.length <= 80000,
      400,
      "La serie supera los 80 000 caracteres. Prepara volúmenes separados.",
    );
    const draft = await db.work.create({
      data: {
        authorId: r.user.id,
        kind: "Libro",
        title: series.title,
        summary: first.summary,
        genre: first.genre,
        cover: first.cover,
        content,
        cents: 0,
        minutes: Math.ceil(content.split(/\s+/).length / 210),
      },
    });
    s.json({ id: draft.id });
  });
  app.post("/api/visibility", signed, async (r, s) => {
    check(typeof r.body.visible === "boolean");
    await db.user.update({
      where: { id: r.user.id },
      data: { publicShelf: r.body.visible },
    });
    s.json({ ok: true });
  });
  app.get("/api/readers", async (r, s) =>
    s.json(
      await db.user.findMany({
        where: { publicShelf: true },
        select: { id: true, name: true },
        take: 100,
        orderBy: { name: "asc" },
      }),
    ),
  );
  app.get("/api/readers/:id", async (r, s) => {
    const u = await db.user.findFirst({
      where: { id: r.params.id, publicShelf: true },
      select: {
        name: true,
        id: true,
        items: {
          where: { kind: { in: ["status", "collection", "fav"] } },
          select: { kind: true, target: true, value: true },
        },
      },
    });
    check(u, 404, "Perfil privado");
    const publishedIds = new Set(
      (
        await db.work.findMany({
          where: {
            state: "PUBLISHED",
            id: { in: u.items.map((x) => x.target) },
          },
          select: { id: true },
        })
      ).map((x) => x.id),
    );
    s.json({ ...u, items: u.items.filter((x) => publishedIds.has(x.target)) });
  });
  app.post("/api/recommend/:id", signed, limit(15), async (r, s) => {
    const to = await db.user.findFirst({
      where: {
        id: r.params.id,
        publicShelf: true,
        items: { some: { kind: "reader", target: r.user.id } },
      },
    });
    const w = await db.work.findFirst({
      where: { id: field(r.body.workId), state: "PUBLISHED" },
    });
    check(to && w, 403, "Solo puedes recomendar a lectores que te siguen");
    await alertUsers(
      db,
      w.id,
      [to.id],
      r.user.name + " te recomienda " + w.title,
    );
    s.json({ ok: true });
  });
}
