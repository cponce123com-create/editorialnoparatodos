import test from "node:test";
import assert from "node:assert/strict";
import {
  encode32,
  totpCode,
  totpMatch,
  sealSecret,
  openSecret,
} from "./totp.js";
test("TOTP reproduce los vectores SHA1 de RFC 6238", () => {
  const secret = encode32(Buffer.from("12345678901234567890"));
  for (const [seconds, expected] of [
    [59, "94287082"],
    [1111111109, "07081804"],
    [1111111111, "14050471"],
    [1234567890, "89005924"],
    [2000000000, "69279037"],
    [20000000000, "65353130"],
  ]) {
    assert.equal(totpCode(secret, seconds * 1000, 8), expected);
  }
  assert.equal(totpMatch(secret, totpCode(secret, 59000), 59000), 1);
  assert.equal(totpMatch(secret, "abcdef", 59000), null);
});
test("Los secretos TOTP cifrados detectan alteraciones", () => {
  const original = process.env.TOTP_ENCRYPTION_KEY;
  try {
    process.env.TOTP_ENCRYPTION_KEY = "a".repeat(64);
    const secret = "JBSWY3DPEHPK3PXP",
      sealed = sealSecret(secret);
    assert.equal(openSecret(sealed), secret);
    assert(!sealed.includes(secret));
    const data = Buffer.from(sealed, "base64");
    data[20] ^= 1;
    assert.throws(() => openSecret(data.toString("base64")));
  } finally {
    if (original === undefined) delete process.env.TOTP_ENCRYPTION_KEY;
    else process.env.TOTP_ENCRYPTION_KEY = original;
  }
});
