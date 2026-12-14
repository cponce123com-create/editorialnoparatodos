import { generateKeyPair, SignJWT } from "jose";
import { verifyId } from "./google.js";
import { cleanArticle } from "./article.js";
import test from "node:test";
import assert from "node:assert/strict";
test("Google comprueba firma, emisor, audiencia, caducidad, correo y nonce", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const sign = (overrides = {}) =>
    new SignJWT({
      nonce: "n",
      email_verified: true,
      email: "reader@example.test",
      iss: "https://accounts.google.com",
      aud: "client",
      sub: "subject",
      exp: Math.floor(Date.now() / 1000) + 60,
      ...overrides,
    })
      .setIssuedAt()
      .setProtectedHeader({ alg: "RS256" })
      .sign(privateKey);
  const verify = (token) => verifyId(token, "client", "n", publicKey);
  assert.equal((await verify(await sign())).sub, "subject");
  for (const invalid of [
    { nonce: "other" },
    { aud: "other" },
    { iss: "other" },
    { exp: 1 },
    { email_verified: false },
  ])
    await assert.rejects(verify(await sign(invalid)));
  await assert.rejects(
    verifyId(
      await sign(),
      "client",
      "n",
      (await generateKeyPair("RS256")).publicKey,
    ),
  );
});
test("El HTML publicado excluye atributos activos y recursos ajenos", () => {
  const result = cleanArticle(
    '<p onclick="x()">Hola</p><img src="https://example.org/image.jpg"><a href="javascript:void(0)">Texto</a><iframe></iframe>',
  );
  assert.match(result, /Hola/);
  assert.doesNotMatch(result, /onclick|iframe|javascript|example.org/);
});
