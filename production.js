import { files, editionFileKey } from "./generated.js";
import { validateSample, publicText } from "./samples.js";
import { collections, chapters, sample, pdf, epub, jacket } from "./books.js";
import { onPublication, alertUsers } from "./readers.js";
import sharp from "sharp";
import QRCode from "qrcode";

const jobs = { editorId: "EDITOR", copyId: "COPY", designId: "DESIGN" };
const stages = {
  DRAFT: { submit: ["EVALUATION", "author"] },
  EVALUATION: {
    changes: ["CHANGES", "editorId"],
    approve: ["COPY", "editorId"],
    reject: ["REJECTED", "editorId"],
  },
  CHANGES: { submit: ["EVALUATION", "author"] },
  COPY: { layout: ["DESIGN", "copyId"], changes: ["CHANGES", "copyId"] },
  DESIGN: { proof: ["PROOF", "designId"], copy: ["COPY", "designId"] },
  PROOF: { accept: ["READY", "author"], revise: ["CHANGES", "author"] },
  READY: { publish: ["LIVE", "editorId"], changes: ["CHANGES", "editorId"] },
  LIVE: { hide: ["WITHDRAWN", "root"] },
  WITHDRAWN: { republish: ["LIVE", "root"] },
};
const root = (u) => u?.role === "SUPERADMIN";
const allows = (e, u, job) =>
  job === "author"
    ? u.id === e.work.authorId
    : root(u) ||
      (jobs[job] &&
        e[job] === u.id &&
        u.craft === jobs[job] &&
        u.id !== e.work.authorId);
const canRead = (e, u) =>
  !!u &&
  (root(u) ||
    u.id === e.work.authorId ||
    Object.keys(jobs).some((j) => allows(e, u, j)));
function scope(e, u) {
  const edit = ["DRAFT", "CHANGES"].includes(e.stage) && allows(e, u, "author");
  const copy = e.stage === "COPY" && allows(e, u, "copyId");
  const design = e.stage === "DESIGN" && allows(e, u, "designId");
  return {
    edit,
    copy,
    design,
    actions: Object.entries(stages[e.stage])
      .filter(([, pair]) => allows(e, u, pair[1]))
      .map(([k]) => k),
  };
}
function entry(u, action, note = "") {
  return { name: u.name, action, note, time: new Date().toISOString() };
}
function draft(
  user,
  title,
  summary,
  genre,
  manuscript,
  authorName = user.name,
) {
  return {
    title,
    summary,
    genre,
    authorId: user.id,
    cover: "/hills.webp",
    kind: "Libro",
    cents: 0,
    content: "",
    state: "REVIEW",
    edition: {
      create: {
        authorName,
        biography: user.bio || "",
        manuscript,
        history: [entry(user, "create")],
      },
    },
  };
}
export function production({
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
}) {
  const optional = (x, n) =>
    typeof x === "string" && x.trim() ? field(x, n) : "";
  const validateText = (s) => {
    const text = field(s, 80000);
    check(
      chapters(text).length <= 150 &&
        text
          .split("\n")
          .every((line) => !line.startsWith("## ") || line.length <= 180),
      400,
      "Máximo 150 capítulos con títulos de hasta 177 caracteres.",
    );
    return text;
  };
  app.post("/api/team/:id", admin, async (r, s) => {
    const craft = field(r.body.craft);
    check(["AUTHOR", ...Object.values(jobs)].includes(craft));
    const result = await db.user.updateMany({
      where: { id: r.params.id, role: "ADMIN", password: { not: "disabled" } },
      data: { craft },
    });
    check(result.count, 404);
    s.json({ ok: true });
  });
  const find = async (id) => {
    const e = await db.edition.findUnique({
      where: { workId: id },
      include: { work: true },
    });
    check(e, 404, "Edición no disponible");
    return e;
  };
  app.get("/api/editions", signed, async (r, s) => {
    const u = r.user;
    const list = await db.edition.findMany({
      where: root(u)
        ? {}
        : {
            OR: [
              { work: { authorId: u.id } },
              ...Object.keys(jobs)
                .filter((j) => jobs[j] === u.craft)
                .map((j) => ({ [j]: u.id })),
            ],
          },
      select: {
        stage: true,
        workId: true,
        revision: true,
        updated: true,
        authorName: true,
        work: { select: { title: true } },
      },
      orderBy: { updated: "desc" },
    });
    s.json({
      list,
      collections: Object.entries(collections).map(
        ([id, [label, bg, ink]]) => ({ id, label, bg, ink }),
      ),
    });
  });
  app.post("/api/editions", editorial, limit(20), async (r, s) => {
    const b = r.body;
    const work = await db.work.create({
      data: draft(
        r.user,
        field(b.title),
        field(b.summary, 1500),
        field(b.genre),
        validateText(b.manuscript),
      ),
    });
    s.json({ id: work.id });
  });
  app.get("/api/editions/:id", signed, async (r, s) => {
    const e = await find(r.params.id);
    check(canRead(e, r.user), 403);
    const { art, ...data } = e;
    const team = root(r.user)
      ? await db.user.findMany({
          where: {
            craft: { in: Object.values(jobs) },
            role: "ADMIN",
            id: { not: e.work.authorId },
          },
          select: { id: true, name: true, craft: true },
        })
      : [];
    s.json({
      ...data,
      hasArt: !!art,
      team,
      ...scope(e, r.user),
      publicSample: e.excerpt || sample(e.manuscript),
    });
  });
  app.post("/api/editions/:id", signed, limit(90), upload, async (r, s) => {
    const u = r.user,
      e = await find(r.params.id),
      b = r.body,
      workId = e.workId;
    check(canRead(e, u), 403);
    check(
      Number(b.revision) === e.revision,
      409,
      "La edición cambió. Vuelve a abrirla.",
    );
    const { edit, copy, design, actions } = scope(e, u);
    const action = field(b.action),
      note = optional(b.note, 1500);
    const data = {},
      work = {};
    if (action === "assign") {
      check(root(u), 403);
      for (const [key, craft] of Object.entries(jobs)) {
        const id = b[key] || null;
        if (id)
          check(
            id !== e.work.authorId &&
              (await db.user.findFirst({
                where: { id: field(id), craft, role: "ADMIN" },
              })),
            400,
            "Asignación no válida",
          );
        data[key] = id;
      }
    } else if (action === "save") {
      check(edit || copy || design, 403);
      if (edit || copy) {
        data.manuscript = validateText(b.manuscript);
        if (e.manuscript !== data.manuscript) {
          data.earlier = [
            ...e.earlier,
            { revision: e.revision, manuscript: e.manuscript },
          ].slice(-5);
        }
        if (edit) data.excerpt = optional(b.excerpt, 4500);
        const excerpt = data.excerpt ?? e.excerpt;
        if (excerpt)
          check(
            excerpt.length <= Math.floor(data.manuscript.length * 0.22),
            400,
            "La muestra personalizada no puede superar el 22 % del original.",
          );

        data.credits = optional(b.credits, 1000);
        data.dedication = optional(b.dedication, 800);
      }
      if (edit) {
        data.authorName = field(b.authorName);
        data.biography = optional(b.biography, 1500);
        data.rights = optional(b.rights, 1000);
        Object.assign(work, {
          title: field(b.title),
          genre: field(b.genre),
          summary: field(b.summary, 1500),
          cents: Math.round(Number(b.price) * 100),
        });
        check(
          Number.isInteger(work.cents) &&
            work.cents >= 0 &&
            work.cents <= 1000000,
        );
      }
      if (edit || design) {
        check(Object.hasOwn(collections, b.collection));
        data.collection = b.collection;
        if (design) data.credits = optional(b.credits, 1000);
        if (b.removeArt) data.art = null;
        if (r.file) {
          const art = sharp(r.file.buffer, { limitInputPixels: 16000000 });
          check(
            ["jpeg", "png", "webp"].includes((await art.metadata()).format),
          );
          data.art = await art
            .rotate()
            .resize(1000, 700, { fit: "inside", withoutEnlargement: true })
            .jpeg({ quality: 88 })
            .toBuffer();
        }
      }
    } else if (action === "note") {
      check(note);
    } else {
      if (action === "submit" && e.work.cents)
        check(
          e.excerpt || sample(e.manuscript),
          400,
          "El original es demasiado breve para generar una muestra.",
        );
      check(
        actions.includes(action),
        403,
        "Esta etapa requiere otra persona o acción",
      );
      if (["reject", "changes", "revise", "copy", "hide"].includes(action))
        check(note, 400, "Añade una explicación para el equipo");
      data.stage = stages[e.stage][action][0];
      if (data.stage === "LIVE") {
        const text = e.work.cents
          ? e.excerpt || sample(e.manuscript)
          : e.manuscript;
        check(
          text && (!e.work.cents || text.length < e.manuscript.length),
          400,
          "Revisa la muestra antes de publicar",
        );
        if (e.work.cents) validateSample(text);
        Object.assign(work, {
          sampleText: e.work.cents ? text : "",
          state: "PUBLISHED",
          created: new Date(),
          content: text,
          minutes: Math.max(1, Math.ceil(text.split(/\s+/).length / 210)),
          cover: "/api/edition-file/" + workId + "/cover",
          gallery: ["/api/edition-file/" + workId + "/back"],
        });
      }
      if (["WITHDRAWN", "REJECTED"].includes(data.stage))
        Object.assign(work, { state: "HIDDEN", featured: false });
    }
    data.history = [...e.history, entry(u, action, note)];
    await db.$transaction(async (tx) => {
      const result = await tx.edition.updateMany({
        where: { workId, revision: e.revision },
        data: { ...data, revision: { increment: 1 } },
      });
      check(result.count, 409, "Otra persona actualizó el expediente");
      if (Object.keys(work).length)
        await tx.work.update({ where: { id: workId }, data: work });
      if (data.stage === "LIVE")
        await onPublication(tx, {
          ...e.work,
          author: { name: e.authorName },
          ...work,
        });
      else if (action !== "save") {
        const ids = [
          e.work.authorId,
          ...Object.keys(jobs).map((j) =>
            Object.hasOwn(data, j) ? data[j] : e[j],
          ),
        ];
        await alertUsers(
          tx,
          workId,
          ids.filter((id) => id !== u.id),
          "Novedades en la mesa editorial · " + e.work.title,
        );
      }
    });
    s.json({ ok: true, revision: e.revision + 1 });
  });
  app.get("/api/edition-file/:id/:format", limit(60), async (r, s) => {
    const { id, format } = r.params;
    check(
      ["epub", "pdf", "cover", "back", "qr", "sample", "sheet"].includes(
        format,
      ),
      404,
    );
    const e = await db.edition.findUnique({
      where: { workId: id },
      include: { work: true },
      omit: { earlier: true, history: true },
    });
    check(e, 404);
    const live = e.stage === "LIVE" && e.work.state === "PUBLISHED";
    const full = ["epub", "pdf"].includes(format);
    check(
      (live && (!full || !e.work.cents)) || canRead(e, r.user),
      403,
      "Archivo privado",
    );
    const link = base + "/obra/" + id;
    const key = editionFileKey(e, format, base);
    if (live && ["cover", "back"].includes(format))
      s.set("Cache-Control", "public, max-age=300");
    if (format === "qr")
      return s
        .type("png")
        .send(
          await files.get(key, () => QRCode.toBuffer(link, { width: 960 })),
        );
    if (["cover", "back"].includes(format))
      return s
        .type("jpeg")
        .send(await files.get(key, () => jacket(e, link, format === "back")));
    if (live && full && !e.work.cents) await metric(id, "downloads");
    if (format === "epub")
      return s
        .attachment(id + ".epub")
        .type("application/epub+zip")
        .send(await files.get(key, () => epub(e, link)));
    if (format === "sample")
      e.work.content = e.work.cents
        ? publicText(e.work).content
        : e.excerpt || sample(e.manuscript);
    const file = await files.get(key, () => pdf(e, link, format));
    if (!r.query.inline) s.attachment(id + "-" + format + ".pdf");
    s.type("pdf").send(file);
  });
  app.get("/api/calls", async (r, s) => {
    const calls = await db.openCall.findMany({
      orderBy: { created: "desc" },
      include: {
        entries: {
          where: root(r.user) ? {} : { userId: r.user?.id || "none" },
          select: { id: true, byline: true, title: true, selected: true },
        },
        _count: { select: { entries: true } },
      },
    });
    s.json(calls);
  });
  app.post("/api/calls", admin, async (r, s) => {
    const b = r.body,
      deadline = new Date(b.deadline);
    check(
      ["MANUSCRIPT", "CONTEST", "ANTHOLOGY"].includes(b.kind) &&
        deadline > new Date(),
    );
    s.json(
      await db.openCall.create({
        data: {
          title: field(b.title),
          rules: field(b.rules, 4000),
          kind: b.kind,
          deadline,
        },
      }),
    );
  });
  app.post("/api/calls/:id/submit", signed, limit(10), async (r, s) => {
    const b = r.body,
      callId = r.params.id;
    check(b.consent === true, 400, "Confirma que tienes los derechos de envío");
    await db.$transaction(async (tx) => {
      const open = await tx.openCall.updateMany({
        where: { id: callId, closed: false, deadline: { gt: new Date() } },
        data: { closed: false },
      });
      check(open.count, 409, "Convocatoria cerrada");
      await tx.submission.create({
        data: {
          callId,
          userId: r.user.id,
          title: field(b.title),
          byline: field(b.byline),
          manuscript: validateText(b.manuscript),
        },
      });
    });
    s.json({ ok: true });
  });
  app.get("/api/submissions/:id", admin, async (r, s) => {
    const row = await db.submission.findUnique({ where: { id: r.params.id } });
    check(row, 404);
    s.json(row);
  });
  app.post("/api/calls/:id/decision", admin, async (r, s) => {
    const id = r.params.id,
      b = r.body;
    const result = await db.$transaction(async (tx) => {
      const call = await tx.openCall.findUnique({ where: { id } });
      check(call && !call.closed, 409, "Convocatoria cerrada");
      check(Array.isArray(b.ids) && b.ids.every((x) => typeof x === "string"));
      const chosen = await tx.submission.findMany({
        where: { callId: id, id: { in: b.ids } },
        orderBy: { created: "asc" },
      });
      check(
        Array.isArray(b.ids) &&
          b.ids.length === chosen.length &&
          (chosen.length <= 1 || call.kind === "ANTHOLOGY"),
      );
      const close = await tx.openCall.updateMany({
        where: { id, closed: false },
        data: {
          closed: true,
          result:
            chosen.map((x) => x.title + " · " + x.byline).join(" / ") ||
            "Sin selección",
        },
      });
      check(close.count, 409);
      if (!chosen.length) return {};
      await tx.submission.updateMany({
        where: { callId: id, id: { in: b.ids } },
        data: { selected: true },
      });
      const anthology = call.kind === "ANTHOLOGY";
      const text = anthology
        ? chosen
            .map(
              (x) => "## " + x.title + " · " + x.byline + "\n\n" + x.manuscript,
            )
            .join("\n\n")
        : chosen[0].manuscript;
      check(
        text.length <= 80000,
        400,
        "La selección supera 80 000 caracteres. Reduce el número de textos.",
      );
      const book = draft(
        r.user,
        anthology ? call.title : chosen[0].title,
        call.title,
        anthology ? "Antología" : "Literatura",
        validateText(text),
        anthology ? "Varios autores" : chosen[0].byline,
      );
      book.edition.create.biography = "";
      book.edition.create.credits = chosen
        .map((x) => x.byline)
        .join(", ")
        .slice(0, 1000);
      if (!anthology) {
        book.authorId = chosen[0].userId;
      }
      const w = await tx.work.create({ data: book });
      await alertUsers(
        tx,
        w.id,
        chosen.map((x) => x.userId),
        "Texto seleccionado · " + call.title,
      );
      return { id: w.id };
    });
    s.json(result);
  });
}
