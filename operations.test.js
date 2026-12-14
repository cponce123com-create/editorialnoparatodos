import test from "node:test";
import assert from "node:assert/strict";
import { sendMail, mailReady } from "./operations.js";
test("Correo HTTPS valida el resultado y evita HTML en el contenido", async () => {
  const original = {
    key: process.env.BREVO_API_KEY,
    from: process.env.MAIL_FROM,
  };
  try {
    process.env.BREVO_API_KEY = "prueba";
    process.env.MAIL_FROM = "editor@example.test";
    assert(mailReady());
    let call;
    await sendMail(
      "lector@example.test",
      "Acceso",
      "código",
      async (url, options) => {
        call = { url, options };
        return { ok: true };
      },
    );
    const body = JSON.parse(call.options.body);
    assert.equal(body.textContent, "código");
    assert.equal(body.to[0].email, "lector@example.test");
    assert.equal(call.url, "https://api.brevo.com/v3/smtp/email");
    await assert.rejects(
      sendMail("x", "x", "x", async () => ({ ok: false })),
      /enviar/,
    );
  } finally {
    for (const [k, v] of [
      ["BREVO_API_KEY", original.key],
      ["MAIL_FROM", original.from],
    ])
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
  }
});
