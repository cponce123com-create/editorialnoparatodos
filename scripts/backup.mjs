import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
const [mode, file] = process.argv.slice(2);
const key = Buffer.from(process.env.BACKUP_KEY || "", "hex");
if (key.length !== 32 || !file || !["save", "restore"].includes(mode))
  throw Error(
    "Usa save|restore archivo y BACKUP_KEY de 64 caracteres hexadecimales",
  );
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) throw Error("Falta DIRECT_URL");
function command(exe, args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, {
      env: { ...process.env, PGDATABASE: url },
      stdio: ["pipe", "pipe", "pipe"],
    });
    const chunks = [];
    child.stdout.on("data", (b) => chunks.push(b));
    let diagnostic = "";
    child.stderr.on("data", (b) => (diagnostic += b.toString().slice(0, 800)));

    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(Buffer.concat(chunks))
        : reject(
            Error(
              exe +
                " terminó con error: " +
                diagnostic
                  .replaceAll(url, "[conexión]")
                  .replace(/postgres(?:ql)?:\/\/[^\s]+/g, "[conexión]"),
            ),
          ),
    );
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}
if (mode === "save") {
  const dump = await command("pg_dump", [
    "--dbname",
    url,
    "--format=custom",
    "--no-owner",
    "--no-acl",
  ]);
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(dump), cipher.final()]);
  await writeFile(
    file,
    Buffer.concat([Buffer.from("NPT1"), iv, cipher.getAuthTag(), encrypted]),
    { mode: 0o600, flag: "wx" },
  );
  console.log("Respaldo cifrado guardado");
} else {
  if (process.env.RESTORE_CONFIRM !== "EMPTY_DATABASE")
    throw Error(
      "Restaura solo en una base vacía con RESTORE_CONFIRM=EMPTY_DATABASE",
    );
  const data = await readFile(file);
  if (data.subarray(0, 4).toString() !== "NPT1")
    throw Error("Formato desconocido");
  const cipher = createDecipheriv("aes-256-gcm", key, data.subarray(4, 16));
  cipher.setAuthTag(data.subarray(16, 32));
  const dump = Buffer.concat([
    cipher.update(data.subarray(32)),
    cipher.final(),
  ]);
  await command(
    "pg_restore",
    [
      "--dbname",
      url,
      "--no-owner",
      "--no-acl",
      "--single-transaction",
      "--exit-on-error",
    ],
    dump,
  );
  console.log("Restauración terminada");
}
