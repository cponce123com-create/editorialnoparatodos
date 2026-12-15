import PDF from "pdfkit";
const latest = { orderBy: { revision: "desc" } };
export const currentFront = (db) => db.frontPage.findFirst(latest);
const scope = (u) =>
  u.role === "SUPERADMIN" ? {} : { work: { authorId: u.id } };
const work = {
  select: {
    title: true,
    state: true,
    launch: true,
    cents: true,
    author: { select: { name: true } },
    edition: { select: { authorName: true, stage: true, revision: true } },
  },
};
const soles = (n) => "S/ " + (n / 100).toFixed(2);
const date = (d) =>
  d
    ? d.toLocaleString("es-PE", { timeZone: "America/Lima" })
    : "Sin fecha registrada";
const deliveryFields = {
  select: {
    issued: true,
    expires: true,
    revoked: true,
    revision: true,
    pdfAt: true,
    epubAt: true,
  },
};
function csvRow(fields) {
  return (
    fields
      .map((value) => {
        const text = String(value ?? "");
        return (
          '"' +
          (/^\s*[=+@-]/.test(text) ? "'" : "") +
          text.replaceAll('"', '""') +
          '"'
        );
      })
      .join(",") + "\r\n"
  );
}
async function exportSales(db, where, res) {
  res.attachment("ventas.csv").type("text/csv");
  res.write(
    "\ufeff" +
      csvRow([
        "Pedido",
        "Creación en Lima",
        "Obra",
        "Autor",
        "Estado",
        "Importe PEN",
        "Cobro",
        "Entrega",
        "Cancelación",
        "Regalía pactada PEN",
        "Liquidación",
        "Regalía abonada PEN",
        "Último PDF",
        "Último EPUB",
      ]),
  );
  let cursor;
  const amount = (n) => (n == null ? "" : (n / 100).toFixed(2));
  const stamp = (x) => (x ? date(x) : "");
  while (!res.destroyed) {
    const rows = await db.order.findMany({
      where,
      take: 250,
      orderBy: { id: "asc" },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { work, delivery: deliveryFields },
      omit: { paymentRef: true, settlementRef: true, requestKey: true },
    });
    if (!rows.length) break;
    const chunk = rows
      .map((o) =>
        csvRow([
          o.id,
          date(o.created),
          o.titleSnapshot || o.work.title,
          o.authorSnapshot || o.work.edition?.authorName || o.work.author.name,
          o.status,
          amount(o.cents),
          stamp(o.paidAt),
          stamp(o.deliveredAt),
          stamp(o.cancelledAt),
          o.rateBps == null
            ? ""
            : amount(Math.round((o.cents * o.rateBps) / 10000)),
          stamp(o.settled),
          amount(o.royalty),
          stamp(o.delivery?.pdfAt),
          stamp(o.delivery?.epubAt),
        ]),
      )
      .join("");
    if (res.destroyed) return;
    if (!res.write(chunk))
      await new Promise((resolve) => {
        const done = () => {
          res.off("close", done);
          res.off("drain", done);
          resolve();
        };
        res.once("drain", done);
        res.once("close", done);
      });
    if (rows.length < 250) break;
    cursor = rows.at(-1).id;
  }
  res.end();
}
export function management({ app, db, check, field, admin, editorial, limit }) {
  app.get("/api/front", admin, async (_, s) =>
    s.json(await db.frontPage.findMany({ ...latest, take: 10 })),
  );
  app.post("/api/front", admin, limit(60), async (r, s) => {
    const { revision, palette, hero, rail, magazine, count } = r.body;
    check(
      Number.isInteger(revision) &&
        ["arena", "bosque", "tinta"].includes(palette) &&
        [3, 6, 9, 12].includes(count) &&
        typeof magazine === "boolean" &&
        typeof rail === "boolean" &&
        typeof hero === "string",
    );
    if (hero)
      check(
        await db.work.count({ where: { id: hero, state: "PUBLISHED" } }),
        400,
        "Selecciona una publicación disponible.",
      );
    const settings = {
      tagline: r.body.tagline ? field(r.body.tagline, 65) : "",
      statement: r.body.statement ? field(r.body.statement, 600) : "",
      hero,
      palette,
      count,
      rail,
      magazine,
      label: field(r.body.label, 45),
      heading: field(r.body.heading, 65),
      announcement: r.body.announcement ? field(r.body.announcement, 150) : "",
    };
    check(
      ((await currentFront(db))?.revision || 0) === revision,
      409,
      "La portada cambió. Vuelve a abrir el editor.",
    );
    s.json(
      await db.frontPage.create({ data: { settings, revision: revision + 1 } }),
    );
  });
  app.get("/api/control", admin, async (_, s) => {
    const [review, comments, clubs, payment, delivery, settlements, live] =
      await Promise.all([
        db.work.count({
          where: { state: "REVIEW", scheduled: null, edition: null },
        }),
        db.response.count({ where: { approved: false } }),
        db.clubPost.count({
          where: { approved: false, folio: { live: true } },
        }),
        db.order.count({ where: { status: "Iniciado" } }),
        db.order.count({ where: { status: "Pagado" } }),
        db.order.count({ where: { status: "Entregado", settled: null } }),
        db.work.count({ where: { state: "PUBLISHED" } }),
      ]);
    s.json({ review, comments, clubs, payment, delivery, settlements, live });
  });
  app.get("/api/agreements", admin, async (_, s) =>
    s.json(await db.agreement.findMany()),
  );
  app.post("/api/agreements/:id", admin, async (r, s) => {
    const workId = r.params.id,
      { revision, rateBps } = r.body;
    check(
      Number.isInteger(rateBps) &&
        rateBps >= 0 &&
        rateBps <= 10000 &&
        Number.isInteger(revision),
    );
    check(
      await db.work.count({
        where: { id: workId, cents: { gt: 0 }, state: "PUBLISHED" },
      }),
      404,
    );
    if (!revision) await db.agreement.create({ data: { workId, rateBps } });
    else
      check(
        (
          await db.agreement.updateMany({
            where: { workId, revision },
            data: { rateBps, revision: { increment: 1 } },
          })
        ).count,
        409,
        "El acuerdo cambió. Actualiza la página.",
      );
    s.json({ ok: true });
  });
  app.get("/api/ledger-authors", admin, async (_, s) =>
    s.json(
      await db.user.findMany({
        where: { works: { some: { orders: { some: {} } } } },
        select: { id: true, name: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
      }),
    ),
  );
  app.get("/api/ledger", editorial, limit(200), async (r, s) => {
    const { filter = "", q = "", month = "" } = r.query,
      page = Number(r.query.page || 1);
    check(
      Number.isInteger(page) &&
        page > 0 &&
        page <= 100000 &&
        typeof q === "string" &&
        q.length <= 100 &&
        [
          "",
          "Iniciado",
          "Pagado",
          "Entregado",
          "Cancelado",
          "Pendiente",
          "Liquidado",
        ].includes(filter),
    );
    const where = scope(r.user);
    if (r.query.author) {
      check(r.user.role === "SUPERADMIN", 403);
      where.work = { authorId: field(r.query.author) };
    }
    if (filter === "Pendiente")
      Object.assign(where, { status: "Entregado", settled: null });
    else if (filter === "Liquidado") where.settled = { not: null };
    else if (filter) where.status = filter;
    if (month) {
      check(
        typeof month === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(month),
      );
      const gte = new Date(month + "-01T05:00:00Z"),
        lt = new Date(gte);
      lt.setUTCMonth(lt.getUTCMonth() + 1);
      where.created = { gte, lt };
    }
    if (q) {
      const match = { contains: q, mode: "insensitive" };
      where.OR = [
        { id: match },
        { titleSnapshot: match },
        { authorSnapshot: match },
        { work: { title: match } },
        { work: { author: { name: match } } },
      ];
      if (r.user.role === "SUPERADMIN") where.OR.push({ paymentRef: match });
    }
    if (r.query.report === "csv") return exportSales(db, where, s);
    const [rows, total, paid, pending] = await db.$transaction([
      db.order.findMany({
        where,
        orderBy: [{ created: "desc" }, { id: "desc" }],
        take: 25,
        skip: (page - 1) * 25,
        include: { work, delivery: deliveryFields },
        omit: {
          requestKey: true,
          paymentRef: r.user.role !== "SUPERADMIN",
          settlementRef: r.user.role !== "SUPERADMIN",
        },
      }),
      db.order.count({ where }),
      db.order.aggregate({
        where: { AND: [where, { status: { in: ["Pagado", "Entregado"] } }] },
        _sum: { cents: true, royalty: true },
      }),
      db.order.groupBy({
        where: { AND: [where, { status: "Entregado", settled: null }] },
        by: ["rateBps", "cents"],
        _count: true,
      }),
    ]);
    let due = 0,
      unknown = 0;
    for (const x of pending)
      if (x.rateBps === null) unknown += x._count;
      else due += Math.round((x.cents * x.rateBps) / 10000) * x._count;
    s.json({ rows, total, paid: paid._sum, due, unknown });
  });
  app.get("/api/receipt/:id", editorial, limit(80), async (r, s) => {
    const o = await db.order.findFirst({
      where: {
        id: r.params.id,
        ...scope(r.user),
        status: { in: ["Pagado", "Entregado"] },
      },
      include: { work },
    });
    check(o, 404, "Comprobante no disponible.");
    const doc = new PDF({ size: "A4", margin: 52 });
    s.attachment("pedido-" + o.id + ".pdf").type("pdf");
    doc.pipe(s);
    doc
      .fillColor("#a63222")
      .fontSize(13)
      .text("NO PARA TODOS.    /    CONTROL INTERNO")
      .moveDown(2);
    doc
      .fillColor("#19352f")
      .font("Times-Roman")
      .fontSize(30)
      .text("Constancia de pago")
      .moveDown();
    doc.font("Helvetica").fontSize(12);
    const lines = [
      ["Pedido", o.id],
      ["Obra", o.titleSnapshot || o.work.title],
      [
        "Autor",
        o.authorSnapshot || o.work.edition?.authorName || o.work.author.name,
      ],
      ["Importe", soles(o.cents)],
      ["Pago", date(o.paidAt)],
      ["Estado", o.status],
    ];
    if (o.deliveredAt) lines.push(["Entrega", date(o.deliveredAt)]);
    if (o.rateBps != null)
      lines.push(["Regalía pactada", o.rateBps / 100 + " %"]);
    if (o.settled)
      lines.push(
        ["Regalía abonada", soles(o.royalty)],
        ["Liquidación", date(o.settled)],
      );
    for (const [label, value] of lines)
      doc.text(label + "    " + value).moveDown(0.6);
    doc
      .moveDown()
      .fontSize(10)
      .text(
        "Registro interno de la editorial. Sin valor de comprobante tributario. Horario de Lima.",
      );
    doc.end();
  });
}
