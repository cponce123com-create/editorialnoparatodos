import { files, editionFileKey } from "./generated.js";
import { pdf, epub } from "./books.js";
const commercial = () => ({
  OR: [{ launch: null }, { launch: { lte: new Date() } }],
  state: "PUBLISHED",
  cents: { gt: 0 },
  edition: { is: { stage: "LIVE" } },
});
const eligible = () => ({
  status: { in: ["Pagado", "Entregado"] },
  cents: { gt: 0 },
  work: commercial(),
});
export function deliveryRoutes({
  app,
  db,
  admin,
  limit,
  check,
  base,
  token,
  digest,
}) {
  app.post("/api/delivery/:id", admin, limit(60), async (r, s) => {
    const orderId = r.params.id;
    if (r.body.action === "revoke") {
      const result = await db.delivery.updateMany({
        where: { orderId, revoked: null },
        data: { revoked: new Date() },
      });
      check(result.count, 409, "El enlace ya no está activo");
      return s.json({ ok: true });
    }
    check(r.body.action === "issue");
    const order = await db.order.findFirst({
      where: { id: orderId, ...eligible() },
      select: { work: { select: { edition: { select: { revision: true } } } } },
    });
    check(
      order,
      409,
      "Se requiere un pedido pagado y una edición comercial publicada.",
    );
    const key = token(),
      issued = new Date(),
      expires = new Date(+issued + 48 * 3600000);
    const data = {
      digest: digest(key),
      issued,
      expires,
      revision: order.work.edition.revision,
      revoked: null,
    };
    await db.delivery.upsert({
      where: { orderId },
      create: { orderId, ...data },
      update: data,
    });
    s.json({ url: base + "/entrega#" + key, expires });
  });
  app.get("/entrega", (_, s) =>
    s
      .set({
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex, nofollow",
      })
      .type("html")
      .send(
        `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Descarga privada · No Para Todos</title><link rel="stylesheet" href="/offline.css"><link rel="stylesheet" href="/extra.css"><script defer src="/delivery.js"></script></head><body><main class="wrap section privateDelivery"><a href="/">NO PARA TODOS.</a><h1>Tu edición digital</h1><p>Elige el formato que prefieras. Puedes descargar ambos durante las 48 horas siguientes a la creación del enlace.</p><div class="row"><button class="btn" value="pdf">Descargar PDF</button><button class="pill" value="epub">Descargar EPUB</button></div><p role="status"></p><small>Este enlace es personal. Si ha caducado, solicita uno nuevo a la editorial por WhatsApp.</small></main></body></html>`,
      ),
  );
  app.post("/api/download", limit(30), async (r, s) => {
    const { key, format } = r.body || {};
    const unavailable =
      "El enlace no está disponible. Solicita uno nuevo a la editorial.";
    check(
      typeof key === "string" &&
        /^[a-f0-9]{64}$/.test(key) &&
        ["pdf", "epub"].includes(format),
      404,
      unavailable,
    );
    const access = {
      digest: digest(key),
      revoked: null,
      expires: { gt: new Date() },
      order: eligible(),
    };
    const grant = await db.delivery.findFirst({
      where: access,
      select: { revision: true, order: { select: { workId: true } } },
    });
    check(grant, 404, unavailable);
    const id = grant.order.workId;
    const e = await db.edition.findFirst({
      where: { workId: id, stage: "LIVE", revision: grant.revision },
      include: { work: true },
      omit: { earlier: true, history: true },
    });
    check(e, 404, unavailable);
    const link = base + "/obra/" + id;
    const file = await files.get(editionFileKey(e, format, base), () =>
      format === "pdf" ? pdf(e, link) : epub(e, link),
    );
    // Revalidar después de generar el archivo por si la editorial revocó el enlace.
    const ok = await db.delivery.updateMany({
      where: {
        ...access,
        expires: { gt: new Date() },
        order: {
          ...eligible(),
          work: {
            ...commercial(),
            edition: { is: { stage: "LIVE", revision: e.revision } },
          },
        },
      },
      data: { [format + "At"]: new Date() },
    });
    check(ok.count, 404, unavailable);
    s.attachment(id + "." + format)
      .type(format === "pdf" ? "pdf" : "application/epub+zip")
      .send(file);
  });
}
