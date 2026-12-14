export function folios({
  app,
  db,
  check,
  field,
  signed,
  admin,
  limit,
  digest,
}) {
  const live = { live: true, kind: "Club" };
  const account = (r) => {
    check(r.body.userId === r.user.id, 409, "Actualiza la sesión.");
    return r.user.id;
  };
  app.get("/api/offline/:id", limit(80), async (r, s) => {
    const w = await db.work.findFirst({
      where: { id: r.params.id, state: "PUBLISHED", cents: 0 },
      select: {
        id: true,
        title: true,
        content: true,
        updated: true,
        penName: true,
        author: { select: { name: true } },
        edition: { select: { authorName: true } },
      },
    });
    check(w, 404, "Solo se guardan lecturas gratuitas publicadas.");
    s.json({
      id: w.id,
      title: w.title,
      content: w.content,
      updated: w.updated,
      author: w.penName || w.edition?.authorName || w.author.name,
    });
  });
  app.post("/api/annotation/:id", signed, limit(150), async (r, s) => {
    const userId = account(r),
      target = r.params.id,
      quote = field(r.body.quote, 400);
    const { start = 0, part = 0 } = r.body;
    check(
      Number.isInteger(start) &&
        start >= 0 &&
        start <= 500000 &&
        Number.isInteger(part) &&
        part >= 0 &&
        part < 10000,
    );
    const id = {
      userId,
      target,
      kind: "annotation",
      key: digest(JSON.stringify([part, start, quote])),
    };
    if (r.body.remove === true) await db.readerItem.deleteMany({ where: id });
    else {
      check(
        await db.work.count({ where: { id: target, state: "PUBLISHED" } }),
        404,
      );
      const value = JSON.stringify({
        quote,
        start,
        part,
        note: r.body.note ? field(r.body.note, 800) : "",
      });
      await db.readerItem.upsert({
        where: { userId_kind_target_key: id },
        create: { ...id, value },
        update: { value },
      });
    }
    s.json({ ok: true });
  });
  app.get("/api/folios", async (r, s) => {
    const root = r.user?.role === "SUPERADMIN";
    const rows = await db.folio.findMany({
      where: root ? {} : { live: true },
      orderBy: { created: "desc" },
    });
    const ids = rows.flatMap((f) => f.works);
    const allowed = new Set(
      (ids.length
        ? await db.work.findMany({
            where: { id: { in: ids }, state: "PUBLISHED" },
            select: { id: true },
          })
        : []
      ).map((w) => w.id),
    );
    const counts = rows.length
      ? await db.readerItem.groupBy({
          by: ["target"],
          where: { kind: "club", target: { in: rows.map((f) => f.id) } },
          _count: true,
        })
      : [];
    const totals = new Map(counts.map((x) => [x.target, x._count]));
    s.json(
      rows.map((f) => ({
        ...f,
        works: f.works.filter((id) => allowed.has(id)),
        members: totals.get(f.id) || 0,
      })),
    );
  });
  app.post("/api/folios", admin, limit(100), async (r, s) => {
    const { kind, works, live, id, revision } = r.body;
    check(
      ["Club", "Edición", "Especial"].includes(kind) &&
        typeof live === "boolean",
    );
    check(
      Array.isArray(works) &&
        works.length > 0 &&
        works.length <= 40 &&
        works.every((x) => typeof x === "string") &&
        new Set(works).size === works.length,
      400,
      "Selecciona de 1 a 40 obras distintas.",
    );
    check(
      (await db.work.count({
        where: { id: { in: works }, state: "PUBLISHED" },
      })) === works.length,
      400,
      "Usa obras publicadas.",
    );
    const data = {
      title: field(r.body.title),
      intro: field(r.body.intro, 1200),
      works,
      live,
      kind,
    };
    if (!id) return s.json(await db.folio.create({ data }));
    check(Number.isInteger(revision));
    check(
      (
        await db.folio.updateMany({
          where: { id: field(id), kind, revision },
          data: { ...data, revision: { increment: 1 } },
        })
      ).count,
      409,
      "La edición cambió. Actualiza la página.",
    );
    s.json({ id });
  });
  app.post("/api/club/:id", signed, limit(60), async (r, s) => {
    const target = r.params.id,
      userId = account(r);
    const key = { target, userId, kind: "club", key: "" };
    if (r.body.join === false) await db.readerItem.deleteMany({ where: key });
    else {
      check(await db.folio.count({ where: { id: target, ...live } }), 404);
      if (r.body.join === true)
        await db.readerItem.upsert({
          where: { userId_kind_target_key: key },
          create: key,
          update: {},
        });
      else {
        check(
          await db.readerItem.count({ where: key }),
          403,
          "Únete al club para participar.",
        );
        await db.clubPost.create({
          data: {
            folioId: target,
            name: r.user.name,
            body: field(r.body.body, 1200),
          },
        });
      }
    }
    s.json({ ok: true });
  });
  app.get("/api/club/:id", async (r, s) => {
    const root = r.user?.role === "SUPERADMIN";
    check(
      await db.folio.count({
        where: {
          id: r.params.id,
          kind: "Club",
          ...(root ? {} : { live: true }),
        },
      }),
      404,
    );
    const where = { folioId: r.params.id };
    const page = async (approved) =>
      db.clubPost.findMany({
        where: { ...where, approved },
        orderBy: { created: "desc" },
        take: 100,
      });
    s.json([...(root ? await page(false) : []), ...(await page(true))]);
  });
  app.post("/api/club-post/:id", admin, async (r, s) => {
    const where = { id: r.params.id };
    check(["approve", "remove"].includes(r.body.action));
    if (r.body.action === "approve")
      await db.clubPost.updateMany({ where, data: { approved: true } });
    else await db.clubPost.deleteMany({ where });
    s.json({ ok: true });
  });
}
