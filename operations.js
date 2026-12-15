import { runtime } from "./runtime.js";
export const mailReady = () =>
  Boolean(process.env.BREVO_API_KEY && process.env.MAIL_FROM);
export async function sendMail(to, subject, text, request = fetch) {
  const r = await request("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      "api-key": process.env.BREVO_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      sender: { email: process.env.MAIL_FROM, name: "No Para Todos" },
      to: [{ email: to }],
      subject,
      textContent: text,
    }),
  });
  if (!r.ok) throw Error("No se pudo enviar el correo");
}
export function launchRoutes({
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
}) {
  app.get("/api/launch", admin, async (_, s) => {
    // Un recorrido por tabla, con la misma instantánea para todos los indicadores.
    const [
      {
        demo,
        real,
        review,
        overdue,
        commercial,
        missingSample,
        delivery,
        settlement,
      },
    ] = await db.$queryRaw`
    SELECT * FROM (
      SELECT
        count(*) FILTER (WHERE state='PUBLISHED' AND id LIKE 'demo%')::int AS demo,
        count(*) FILTER (WHERE state='PUBLISHED' AND id NOT LIKE 'demo%')::int AS real,
        count(*) FILTER (WHERE state='REVIEW')::int AS review,
        count(*) FILTER (WHERE state='REVIEW' AND scheduled <= (now() AT TIME ZONE 'UTC'))::int AS overdue,
        count(*) FILTER (WHERE state='PUBLISHED' AND id NOT LIKE 'demo%' AND cents>0)::int AS commercial,
        count(*) FILTER (WHERE state='PUBLISHED' AND id NOT LIKE 'demo%' AND cents>0 AND btrim("sampleText")='')::int AS "missingSample"
      FROM "Work" WHERE state IN ('PUBLISHED','REVIEW')
    ) works CROSS JOIN (
      SELECT count(*) FILTER (WHERE status='Pagado')::int AS delivery,
        count(*) FILTER (WHERE status='Entregado' AND settled IS NULL)::int AS settlement
      FROM "Order" WHERE "workId" NOT LIKE 'demo%' AND status IN ('Pagado','Entregado')
    ) orders`;
    s.json({
      scheduler: (process.env.PUBLICATION_TOKEN || "").length >= 32,
      overdue,
      commerce: { commercial, missingSample, delivery, settlement },
      runtime: runtime.snapshot(),
      mail: mailReady(),
      publicUrl: base,
      google: Boolean(
        process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
      ),
      cloudinary: Boolean(process.env.CLOUDINARY_URL),
      whatsapp: /^\d{9,15}$/.test(process.env.WHATSAPP_NUMBER || ""),
      demo,
      real,
      review,
    });
  });
  app.get("/readyz", limit(120), async (_, s) => {
    try {
      await db.$queryRaw`SELECT 1`;
      s.set("Cache-Control", "no-store").json({ ok: true });
    } catch {
      s.status(503).json({ ok: false });
    }
  });
  app.post("/api/email-request", limit(4), async (r, s) => {
    check(
      mailReady(),
      503,
      "El correo de recuperación aún no está configurado.",
    );
    const address = email(r.body.email);
    const u = await db.user.findUnique({
      where: { email: address },
      select: { id: true, password: true },
    });
    if (u && u.password !== "disabled" && u.password !== "google-only") {
      const code = token();
      await db.user.update({
        where: { id: u.id },
        data: {
          resetDigest: digest(code),
          resetUntil: new Date(Date.now() + 900000),
        },
      });
      try {
        await sendMail(
          address,
          "Recupera tu acceso a No Para Todos",
          "Solicitaste restablecer tu contraseña. Este código vence en 15 minutos y se puede usar una vez.\n\n" +
            code +
            "\n\nAbre " +
            base +
            "/#recuperar y úsalo en el campo de código. Si no lo solicitaste, puedes ignorar este correo.",
        );
      } catch {
        await db.user.updateMany({
          where: { id: u.id, resetDigest: digest(code) },
          data: { resetDigest: null, resetUntil: null },
        });
      }
    }
    s.json({
      ok: true,
      message:
        "Si la cuenta admite recuperación por correo, recibirás un código.",
    });
  });
  app.post("/api/email-notifications", signed, limit(3), async (r, s) => {
    check(mailReady(), 503, "Correo pendiente de configuración");
    check(r.body.confirm === true);
    const alerts = await db.alert.findMany({
      where: { userId: r.user.id, seen: false },
      orderBy: { created: "desc" },
      take: 10,
      select: { message: true },
    });
    check(alerts.length, 400, "No tienes avisos pendientes");
    await sendMail(
      r.user.email,
      "Tus avisos de No Para Todos",
      alerts.map((x) => x.message).join("\n\n") +
        "\n\nAbre tu biblioteca en " +
        base +
        "/#biblioteca",
    );
    s.json({ ok: true });
  });
  app.post("/api/email-test", signed, limit(3), async (r, s) => {
    check(mailReady(), 503, "Correo pendiente de configuración");
    check(r.body.confirm === true);
    await sendMail(
      r.user.email,
      "Notificación de No Para Todos",
      "Esta es la notificación de prueba que solicitaste desde tu cuenta.",
    );
    s.json({ ok: true });
  });
}
