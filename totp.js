import {
  createHmac,
  randomBytes,
  createCipheriv,
  createDecipheriv,
  timingSafeEqual,
} from "node:crypto";
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function encode32(bytes) {
  let bits = 0,
    value = 0,
    out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += alphabet[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) out += alphabet[(value << (5 - bits)) & 31];
  return out;
}
function decode32(text) {
  let bits = 0,
    value = 0,
    out = [];
  for (const c of text.replace(/=+$/, "").toUpperCase()) {
    const n = alphabet.indexOf(c);
    if (n < 0) throw Error("Secreto TOTP inválido");
    value = (value << 5) | n;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}
export function totpCode(secret, time = Date.now(), digits = 6) {
  const input = Buffer.alloc(8);
  input.writeBigUInt64BE(BigInt(Math.floor(time / 30000)));
  const h = createHmac("sha1", decode32(secret)).update(input).digest(),
    offset = h[19] & 15;
  return String((h.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).padStart(
    digits,
    "0",
  );
}
export function totpMatch(secret, code, time = Date.now()) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return null;
  for (const offset of [0, -1, 1]) {
    const at = time + offset * 30000;
    if (
      at >= 0 &&
      timingSafeEqual(Buffer.from(code), Buffer.from(totpCode(secret, at)))
    )
      return Math.floor(at / 30000);
  }
  return null;
}
export function totpKey() {
  const key = process.env.TOTP_ENCRYPTION_KEY;
  if (!/^[a-f0-9]{64}$/i.test(key || ""))
    throw Error(
      "Configura TOTP_ENCRYPTION_KEY con 64 caracteres hexadecimales",
    );
  return Buffer.from(key, "hex");
}
export function sealSecret(secret) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", totpKey(), iv);
  const data = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
export function openSecret(value) {
  const data = Buffer.from(value, "base64"),
    decipher = createDecipheriv("aes-256-gcm", totpKey(), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([
    decipher.update(data.subarray(28)),
    decipher.final(),
  ]).toString("utf8");
}
export const makeSecret = () => encode32(randomBytes(20));
