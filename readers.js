import { Prisma } from "@prisma/client";
import { publicAuthorWhere } from "./blog.js";
import { equalCredential } from "./credentials.js";
import { mailReady, sendMail } from "./operations.js";
import { peruDay } from "./reach.js";
// Per-account items are updated independently, so saving one work on a device
// never replaces the rest of the library from a stale snapshot.
export async function alertUsers(tx, workId, ids, message) {
  const recipients = await tx.user.findMany({
    where: {
      id: { in: [...new Set(ids.filter(Boolean))] },
      notify: true,
      password: { not: "disabled" },
    },
    select: { id: true },
  });
  if (recipients.length)
    await tx.alert.createMany({
      data: recipients.map(({ id }) => ({ userId: id, workId, message })),
    });
}
export async function onPublication(tx, w) {
  const list = await tx.readerItem.findMany({
    where: {
      OR: [
        { kind: "follow", target: w.signatureId || w.authorId },
        ...(w.seriesId ? [{ kind: "series", target: w.seriesId }] : []),
      ],
    },
    select: { userId: true },
  });
  await alertUsers(
    tx,
    w.id,
    [w.authorId, ...list.map((x) => x.userId)],
    "Nueva publicación de " + (w.penName || w.author.name) + " · " + w.title,
  );
}
export function readerRoutes({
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
}) {
  const resetFields = { backup: null, resetDigest: null, resetUntil: null };

  const registrationMessage = {
    ok: true,
    message:
      "Si el correo admite registro, recibirás un código para verificarlo.",
  };
  app.post("/api/register", limit(6), async (r, s) => {
    check(
      mailReady(),
      503,
      "La verificación por correo aún no está configurada. Puedes continuar con Google si está disponible.",
    );
    const addr = email(r.body.email),
      name = field(r.body.name, 60),
      password = await hash(pass(r.body.password));
    check(!addr.endsWith(".invalid") && !/[<>,;:]/.test(addr));
    if (await db.user.findUnique({ where: { email: addr } }))
      return s.json(registrationMessage);
    const code = token(),
      now = new Date(),
      tokenHash = digest(code);
    const pending = await db.pendingReader.findUnique({
      where: { email: addr },
    });
    if (pending && now - pending.requested < 60000)
      return s.json(registrationMessage);
    const data = {
      name,
      password,
      tokenHash,
      expires: new Date(+now + 900000),
      requested: now,
    };
    await db.pendingReader.upsert({
      where: { email: addr },
      create: { email: addr, ...data },
      update: data,
    });
    try {
      await (app.locals.sendVerification || sendMail)(
        addr,
        "Verifica tu cuenta de lector",
        "Para activar tu cuenta de No Para Todos, introduce este código en la pantalla de verificación. Caduca en 15 minutos.\n\n" +
          code +
          "\n\n" +
          base +
          "/#verificar",
      );
    } catch {
      await db.pendingReader.deleteMany({ where: { email: addr, tokenHash } });
      console.error("No se pudo enviar el correo de verificación");
    }
    s.json(registrationMessage);
  });
  app.post("/api/verify-reader", limit(8), async (r, s) => {
    const addr = email(r.body.email),
      code = field(r.body.code, 128);
    const sid = token(),
      backup = token().slice(0, 32),
      maxAge = 86400000;
    await db.$transaction(async (tx) => {
      const pending = await tx.pendingReader.findFirst({
        where: {
          email: addr,
          tokenHash: digest(code),
          expires: { gt: new Date() },
        },
      });
      check(pending, 400, "Código inválido o vencido.");
      check(
        !(await tx.user.count({ where: { email: addr } })),
        400,
        "Código inválido o vencido.",
      );
      check(
        (
          await tx.pendingReader.deleteMany({
            where: {
              email: addr,
              tokenHash: pending.tokenHash,
              expires: { gt: new Date() },
            },
          })
        ).count,
        400,
        "Código inválido o vencido.",
      );
      await tx.user.create({
        data: {
          email: addr,
          name: pending.name,
          password: pending.password,
          role: "READER",
          backup: digest(backup),
          sessions: {
            create: {
              hash: digest(sid),
              expires: new Date(Date.now() + maxAge),
            },
          },
        },
      });
    });
    s.cookie("sid", sid, { ...cookie, maxAge }).json({ backup });
  });
  app.post("/api/recover", limit(8), async (r, s) => {
    const addr = email(r.body.email),
      secret = digest(field(r.body.code, 128)),
      password = await hash(pass(r.body.password));
    const backup = token().slice(0, 32);
    await db.$transaction(async (tx) => {
      const where = {
        email: addr,
        password: { not: "disabled" },
        OR: [
          { backup: secret },
          { resetDigest: secret, resetUntil: { gt: new Date() } },
        ],
      };
      const changed = await tx.user.updateMany({
        where,
        data: { ...resetFields, password, backup: digest(backup) },
      });
      check(changed.count === 1, 400, "Código inválido o vencido");
      await tx.session.deleteMany({ where: { user: { email: addr } } });
    });
    s.clearCookie("sid", cookie).json({ backup });
  });
  app.post("/api/backup", signed, limit(6), async (r, s) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: r.user.id } });
    check(
      equalCredential(
        await hash(pass(r.body.current), u.password.split(":")[0]),
        u.password,
      ),
      403,
      "Contraseña incorrecta",
    );
    const backup = token().slice(0, 32);
    await db.user.update({
      where: { id: u.id, password: u.password },
      data: { backup: digest(backup) },
    });
    s.json({ backup });
  });
  app.get("/api/reading-list", signed, limit(120), async (r, s) => {
    const page = Number(r.query.pagina ?? 1),
      kind = r.query.kind;
    check(
      Number.isSafeInteger(page) &&
        page > 0 &&
        page <= 100000 &&
        ["progress", "follow"].includes(kind),
    );
    const signature = Prisma.sql`CASE WHEN w."penName"<>'' THEN w."signatureId" ELSE w."authorId" END`;
    const [result] = await db.$queryRaw`
    WITH visible AS (
      SELECT w.id,w.title,w.genre,w.kind,${signature} AS "authorId",
      coalesce(nullif(w."penName",''),e."authorName",u.name) AS author,
      ${kind === "progress" ? Prisma.sql`i.updated` : Prisma.sql`w.created`} AT TIME ZONE 'UTC' AS created
      FROM "ReaderItem" i JOIN "Work" w ON i.target=${kind === "progress" ? Prisma.sql`w.id` : signature}
      JOIN "User" u ON u.id=w."authorId" LEFT JOIN "Edition" e ON e."workId"=w.id
      WHERE i."userId"=${r.user.id} AND i.kind=${kind} AND w.state='PUBLISHED'
    )
    SELECT count(*)::int AS total,coalesce((SELECT json_agg(t) FROM
      (SELECT * FROM visible ORDER BY created DESC,id LIMIT 12 OFFSET ${(page - 1) * 12}) t),'[]'::json) AS entries FROM visible`;
    s.json({ ...result, page, userId: r.user.id });
  });
  app.get("/api/library", signed, async (r, s) => {
    const userId = r.user.id;
    // xmin cambia con cada escritura. La huella solo sirve para evitar transferir
    // de nuevo una biblioteca idéntica, nunca para autorizar el acceso.
    const [stamp] = await db.$queryRaw`
      SELECT md5(concat_ws(':', id, xmin::text,
        (SELECT string_agg(xmin::text, ',' ORDER BY kind, target, key)
           FROM "ReaderItem" WHERE "userId"=${userId}),
        (SELECT string_agg(xmin::text, ',' ORDER BY id)
           FROM "Alert" WHERE "userId"=${userId}))) AS revision
      FROM "User" WHERE id=${userId}`;
    if (stamp && stamp.revision === r.query.revision)
      return s.json({ userId, unchanged: true });
    const [items, alerts, account] = await Promise.all([
      db.readerItem.findMany({
        where: { userId },
        orderBy: { updated: "desc" },
        select: { target: true, kind: true, value: true, updated: true },
      }),
      db.alert.findMany({
        where: { userId },
        orderBy: { created: "desc" },
        take: 60,
        select: {
          id: true,
          message: true,
          workId: true,
          seen: true,
          created: true,
        },
      }),
      db.user.findUniqueOrThrow({
        where: { id: userId },
        select: { notify: true, publicShelf: true },
      }),
    ]);
    s.json({
      revision: stamp?.revision,
      items,
      alerts,
      notify: account.notify,
      publicShelf: account.publicShelf,
      userId,
    });
  });
  app.post("/api/library", signed, limit(300), async (r, s) => {
    const { kind, target, on } = r.body,
      userId = r.user.id;
    check(
      [
        "fav",
        "follow",
        "notes",
        "topic",
        "progress",
        "status",
        "collection",
        "reader",
        "goal",
        "series",
      ].includes(kind) && typeof on === "boolean",
    );
    field(target, 120);
    check(
      r.body.userId === userId,
      409,
      "Cambió la sesión. Actualiza la página.",
    );
    if (on && kind === "reader")
      check(
        target !== userId &&
          (await db.user.findFirst({
            where: { id: target, publicShelf: true },
          })),
        404,
      );
    else if (on && kind === "goal")
      check(/^20\d{2}$/.test(target) && /^[1-9]\d{0,3}$/.test(r.body.value));
    else if (on) {
      const match =
        kind === "series"
          ? { seriesId: target }
          : kind === "follow"
            ? publicAuthorWhere(target)
            : kind === "topic"
              ? { genre: target }
              : { id: target };
      check(
        await db.work.findFirst({
          where: { ...match, state: "PUBLISHED" },
          select: { id: true },
        }),
        404,
      );
    }
    if (on && kind === "status")
      check(
        [
          "Quiero leer",
          "Leyendo",
          "Terminado",
          "En pausa",
          "Abandonado",
        ].includes(r.body.value),
      );
    const value =
      on && ["status", "goal", "collection"].includes(kind)
        ? field(r.body.value, 60)
        : on && kind === "notes"
          ? field(r.body.value, 400)
          : on && kind === "progress"
            ? field(r.body.value, 50)
            : "";
    if (kind === "progress" && on)
      check(/^\d{1,4}:(?:\d{1,2}|100)$/.test(value));

    const where = { userId, kind, target };
    await db.$transaction(async (tx) => {
      if (kind === "status" && value === "Terminado") {
        const id = {
          userId,
          kind: "finished",
          target,
          key: new Date(Date.now() - 18000000).getUTCFullYear().toString(),
        };
        await tx.readerItem.upsert({
          where: { userId_kind_target_key: id },
          create: { ...id, value: id.key },
          update: {},
        });
      }
      if (kind === "progress" && on && r.body.initial === true) {
        await tx.readerItem.createMany({
          data: [{ ...where, value }],
          skipDuplicates: true,
        });
        return;
      }
      if (kind === "follow") {
        const result = on
          ? await tx.readerItem.createMany({
              data: [where],
              skipDuplicates: true,
            })
          : await tx.readerItem.deleteMany({ where });
        if (result.count) {
          const key = on ? "gained" : "lost",
            id = { authorId: target, day: peruDay() };
          await tx.audience.upsert({
            where: { authorId_day: id },
            create: { ...id, [key]: 1 },
            update: { [key]: { increment: 1 } },
          });
        }
        return;
      }
      if (on) {
        const id = { ...where, key: kind === "notes" ? digest(value) : "" };
        await tx.readerItem.upsert({
          where: { userId_kind_target_key: id },
          create: { ...id, value },
          update: { value, updated: new Date() },
        });
      } else await tx.readerItem.deleteMany({ where });
    });
    s.json({ ok: true });
  });
  app.post("/api/alerts", signed, async (r, s) => {
    const userId = r.user.id;
    if (typeof r.body.notify === "boolean")
      await db.user.update({
        where: { id: userId },
        data: { notify: r.body.notify },
      });
    else
      await db.alert.updateMany({
        where: { userId, seen: false },
        data: { seen: true },
      });
    s.json({ ok: true });
  });
}
