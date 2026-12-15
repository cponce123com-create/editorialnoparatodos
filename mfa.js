import QRCode from "qrcode";
import { equalCredential } from "./credentials.js";
import { randomBytes } from "node:crypto";
import { makeSecret, sealSecret, openSecret, totpMatch } from "./totp.js";
export function mfaRoutes({ app, db, signed, limit, check, hash, digest }) {
  async function password(r, u) {
    if (u.password === "google-only") return;
    const actual = await hash(
      String(r.body.current || ""),
      u.password.split(":")[0],
    );
    check(equalCredential(actual, u.password), 403, "Contraseña incorrecta");
  }
  app.post("/api/mfa-start", signed, limit(8), async (r, s) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: r.user.id } });
    check(!u.totpEnabled, 409, "El autenticador ya está configurado");
    await password(r, u);
    const secret = makeSecret();
    const change = await db.user.updateMany({
      where: { id: u.id, totpEnabled: false },
      data: { totpPending: sealSecret(secret) },
    });
    check(change.count, 409);
    const uri =
      "otpauth://totp/" +
      encodeURIComponent("No Para Todos:" + u.email) +
      "?secret=" +
      secret +
      "&issuer=No%20Para%20Todos&algorithm=SHA1&digits=6&period=30";
    const qr = await QRCode.toDataURL(uri, { margin: 4, scale: 6 });
    s.set("Cache-Control", "private, no-store").json({ secret, uri, qr });
  });
  app.post("/api/mfa-confirm", signed, limit(8), async (r, s) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: r.user.id } });
    check(
      !u.totpEnabled && u.totpPending,
      409,
      "Inicia la configuración del autenticador",
    );
    const counter = totpMatch(openSecret(u.totpPending), r.body.code);
    check(counter !== null, 400, "Código inválido");
    const codes = Array.from({ length: 8 }, () =>
      randomBytes(12).toString("hex"),
    );
    await db.$transaction(async (tx) => {
      check(
        (
          await tx.user.updateMany({
            where: { id: u.id, totpPending: u.totpPending, totpEnabled: false },
            data: {
              totpSecret: u.totpPending,
              totpPending: null,
              totpEnabled: true,
              totpCounter: counter,
            },
          })
        ).count,
        409,
      );
      await tx.mfaCode.deleteMany({ where: { userId: u.id } });
      await tx.mfaCode.createMany({
        data: codes.map((code) => ({ userId: u.id, hash: digest(code) })),
      });
      await tx.session.deleteMany({
        where: { userId: u.id, hash: { not: r.sessionHash } },
      });
      await tx.session.update({
        where: { hash: r.sessionHash },
        data: { mfa: true },
      });
    });
    s.json({ codes });
  });
  app.post("/api/mfa-verify", signed, limit(8), async (r, s) => {
    const u = await db.user.findUniqueOrThrow({ where: { id: r.user.id } });
    check(u.totpEnabled && u.totpSecret, 400);
    const counter = totpMatch(openSecret(u.totpSecret), r.body.code);
    check(counter !== null, 400, "Código inválido");
    await db.$transaction(async (tx) => {
      check(
        (
          await tx.user.updateMany({
            where: {
              id: u.id,
              totpEnabled: true,
              totpSecret: u.totpSecret,
              OR: [{ totpCounter: null }, { totpCounter: { lt: counter } }],
            },
            data: { totpCounter: counter },
          })
        ).count,
        409,
        "El código ya fue usado. Espera el siguiente.",
      );
      await tx.session.update({
        where: { hash: r.sessionHash },
        data: { mfa: true },
      });
    });
    s.json({ ok: true });
  });
  app.post("/api/mfa-recover", signed, limit(6), async (r, s) => {
    check(
      typeof r.body.code === "string" && /^[a-f0-9]{24}$/i.test(r.body.code),
      400,
      "Código de respaldo inválido",
    );
    await db.$transaction(async (tx) => {
      check(
        (
          await tx.mfaCode.deleteMany({
            where: {
              userId: r.user.id,
              hash: digest(r.body.code.toLowerCase()),
            },
          })
        ).count,
        400,
        "Código de respaldo inválido o utilizado",
      );
      await tx.mfaCode.deleteMany({ where: { userId: r.user.id } });
      await tx.user.update({
        where: { id: r.user.id },
        data: {
          totpEnabled: false,
          totpSecret: null,
          totpPending: null,
          totpCounter: null,
        },
      });
      await tx.session.deleteMany({
        where: { userId: r.user.id, hash: { not: r.sessionHash } },
      });
      await tx.session.update({
        where: { hash: r.sessionHash },
        data: { mfa: false },
      });
    });
    s.json({ ok: true, setupRequired: true });
  });
}
