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
    where: { kind: "follow", target: w.authorId },
    select: { userId: true },
  });
  await alertUsers(
    tx,
    w.id,
    [w.authorId, ...list.map((x) => x.userId)],
    "Nueva publicación de " + w.author.name + " · " + w.title,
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
  const configured = () =>
    Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
  const resetFields = { backup: null, resetDigest: null, resetUntil: null };
  app.post("/api/register", limit(6), async (r, s) => {
    const b = r.body,
      backup = token().slice(0, 32);
    const addr = email(b.email);
    check(!addr.endsWith(".invalid") && !/[<>,;:]/.test(addr));
    const sid = token(),
      maxAge = 86400000;
    await db.user.create({
      data: {
        name: field(b.name, 60),
        email: addr,
        password: await hash(pass(b.password)),
        role: "READER",
        backup: digest(backup),
        sessions: {
          create: { hash: digest(sid), expires: new Date(Date.now() + maxAge) },
        },
      },
    });
    s.cookie("sid", sid, { ...cookie, maxAge }).json({ backup });
  });
  app.get("/api/recovery", (_, s) => s.json({ email: configured() }));
  app.post("/api/forgot", limit(5), async (r, s) => {
    check(
      configured(),
      503,
      "Usa tu código de respaldo. El correo aún no está configurado.",
    );
    const address = email(r.body.email);
    s.json({ ok: true });
    // Respond identically before doing the lookup, including for unknown accounts.
    try {
      const code = token().slice(0, 32),
        resetDigest = digest(code);
      const changed = await db.user.updateMany({
        where: {
          email: address,
          password: { not: "disabled" },
          OR: [
            { resetUntil: null },
            { resetUntil: { lt: new Date(Date.now() + 14 * 60000) } },
          ],
        },
        data: { resetDigest, resetUntil: new Date(Date.now() + 15 * 60000) },
      });
      if (!changed.count) return;
      await app.locals.sendRecovery(address, code);
    } catch {
      console.error("Fallo del proveedor de recuperación");
    }
  });
  app.locals.sendRecovery = async (address, code) => {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + process.env.RESEND_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.MAIL_FROM,
        to: [address],
        subject: "Recupera tu acceso a No Para Todos",
        text:
          "Tu código de recuperación es " +
          code +
          "\n\nVálido durante 15 minutos. Ingresa el código en " +
          base +
          "/#recuperar . Si no lo solicitaste, ignora este mensaje.",
      }),
    });
    if (!response.ok) throw Error("Correo no enviado");
  };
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
      (await hash(pass(r.body.current), u.password.split(":")[0])) ===
        u.password,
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
  app.get("/api/library", signed, async (r, s) => {
    const userId = r.user.id;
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
        select: { notify: true },
      }),
    ]);
    s.json({ items, alerts, notify: account.notify, userId });
  });
  app.post("/api/library", signed, limit(300), async (r, s) => {
    const { kind, target, on } = r.body,
      userId = r.user.id;
    check(
      ["fav", "follow", "notes", "topic", "progress"].includes(kind) &&
        typeof on === "boolean",
    );
    field(target, 120);
    check(
      r.body.userId === userId,
      409,
      "Cambió la sesión. Actualiza la página.",
    );
    if (on) {
      const match =
        kind === "follow"
          ? { authorId: target }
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
    const value =
      on && kind === "notes"
        ? field(r.body.value, 400)
        : on && kind === "progress"
          ? field(r.body.value, 50)
          : "";
    if (kind === "progress" && on)
      check(/^\d{1,4}:(?:\d{1,2}|100)$/.test(value));
    const where = { userId, kind, target };
    if (on) {
      const id = { ...where, key: kind === "notes" ? digest(value) : "" };
      await db.readerItem.upsert({
        where: { userId_kind_target_key: id },
        create: { ...id, value },
        update: { value, updated: new Date() },
      });
    } else await db.readerItem.deleteMany({ where });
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
