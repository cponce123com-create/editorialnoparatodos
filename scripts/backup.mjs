import { spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFile, writeFile, open } from "node:fs/promises";
const [mode, file] = process.argv.slice(2);
const key = Buffer.from(process.env.BACKUP_KEY || "", "hex");
if (
  !/^[a-f0-9]{64}$/i.test(process.env.BACKUP_KEY || "") ||
  !file ||
  !["save", "verify", "restore"].includes(mode)
)
  throw Error(
    "Usa save|verify|restore archivo y BACKUP_KEY de 64 caracteres hexadecimales",
  );
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (mode !== "verify" && !url) throw Error("Falta DIRECT_URL");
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
// Comprueba el contenedor sin escribir el volcado en disco ni conectar a PostgreSQL.
async function verify(path) {
  const handle = await open(path, "r");
  try {
    const header = Buffer.alloc(32);
    const { bytesRead } = await handle.read(header, 0, 32, 0);
    if (bytesRead !== 32 || !header.subarray(0, 4).equals(Buffer.from("NPT1")))
      throw Error("Cabecera de respaldo inválida");
    const cipher = createDecipheriv("aes-256-gcm", key, header.subarray(4, 16));
    cipher.setAuthTag(header.subarray(16, 32));
    let signature = Buffer.alloc(0),
      size = 0;
    for await (const chunk of handle.createReadStream({
      start: 32,
      autoClose: false,
    })) {
      const data = cipher.update(chunk);
      size += data.length;
      if (signature.length < 5)
        signature = Buffer.concat([
          signature,
          data.subarray(0, 5 - signature.length),
        ]);
    }
    try {
      cipher.final();
    } catch {
      throw Error("Respaldo alterado, incompleto o clave incorrecta");
    }
    if (!signature.equals(Buffer.from("PGDMP")) || size <= 5)
      throw Error("El contenido no es un volcado de PostgreSQL");
    console.log(
      "Integridad y clave verificadas · " + size + " bytes de volcado",
    );
  } finally {
    await handle.close();
  }
}
if (mode === "verify") await verify(file);
else if (mode === "save") {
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
  await verify(file);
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
