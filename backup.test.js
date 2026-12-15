import test from "node:test";
import assert from "node:assert/strict";
import { createCipheriv, randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("Verificación local de respaldo sin conexión, credenciales de Neon ni pg_restore", () => {
  const dir = mkdtempSync(join(tmpdir(), "npt-"));
  try {
    const path = join(dir, "prueba.nptbackup"),
      key = randomBytes(32);
    function encrypt(plain) {
      const iv = randomBytes(12),
        cipher = createCipheriv("aes-256-gcm", key, iv);
      const body = Buffer.concat([cipher.update(plain), cipher.final()]);
      return Buffer.concat([
        Buffer.from("NPT1"),
        iv,
        cipher.getAuthTag(),
        body,
      ]);
    }
    const data = encrypt(
      Buffer.concat([Buffer.from("PGDMP"), randomBytes(180000)]),
    );
    const verify = (input, secret = key.toString("hex")) => {
      writeFileSync(path, input);
      return spawnSync(
        process.execPath,
        ["scripts/backup.mjs", "verify", path],
        { env: { BACKUP_KEY: secret, PATH: dir }, encoding: "utf8" },
      );
    };
    assert.equal(verify(data).status, 0);
    for (const bad of [
      data.subarray(0, 20),
      data.subarray(0, -1),
      encrypt("otro formato"),
    ])
      assert.notEqual(verify(bad).status, 0);
    assert.notEqual(verify(data, randomBytes(32).toString("hex")).status, 0);
    data[40] ^= 1;
    assert.notEqual(verify(data).status, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
