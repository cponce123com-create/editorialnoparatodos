// Solo para el operador con acceso a DATABASE_URL. Nunca expone una ruta HTTP.
import { db } from "./server.js";
import { randomBytes, scrypt } from "node:crypto";
import { promisify } from "node:util";
const email = process.env.SUPERADMIN_EMAIL?.trim().toLowerCase();
const next = process.env.RECOVERY_PASSWORD;
if (!email || !next || next.trim().length < 14 || next.length > 200)
  throw Error("Revisa SUPERADMIN_EMAIL y RECOVERY_PASSWORD");
const { id } = await db.user.findFirstOrThrow({
  where: { email, role: "SUPERADMIN" },
  select: { id: true },
});
const salt = randomBytes(32).toString("hex");
const password =
  salt + ":" + (await promisify(scrypt)(next, salt, 64)).toString("hex");
await db.$transaction([
  db.user.update({
    where: { id },
    data: { password, backup: null, resetDigest: null, resetUntil: null },
  }),
  db.session.deleteMany({ where: { userId: id } }),
]);
await db.$disconnect();
console.log("Clave del superadmin actualizada. Sesiones cerradas.");
