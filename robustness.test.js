import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { parseUpdated } from "./dates.js";
import { captureError } from "./errors.js";
import { installShutdown } from "./shutdown.js";
test("Las fechas inválidas fallan con 400", () => {
  for (const value of ["", null, undefined, "fecha-inválida", "2026-13-10"])
    assert.throws(
      () => parseUpdated(value),
      (e) => e.codeHttp === 400,
    );
  assert.equal(
    parseUpdated("2026-12-14T00:00:00.000Z").toISOString(),
    "2026-12-14T00:00:00.000Z",
  );
});
test("El reporte conserva mensaje y traza, omite secretos y permite DSN opcional", async () => {
  const output = [],
    requests = [];
  const env = {
    SENTRY_DSN: "https://public@example.test/123",
    DATABASE_URL: "postgresql://user:secret@db/test",
    NODE_ENV: "test",
  };
  await captureError(new Error("Fallo " + env.DATABASE_URL), {
    env,
    logger: (x) => output.push(x),
    request: async (url, args) => {
      requests.push([url, args]);
      return { ok: true };
    },
  });
  assert(output[0].includes("Error: Fallo"));
  assert(!output[0].includes("user:secret"));
  assert.equal(requests[0][0].pathname, "/api/123/envelope/");
  const event = JSON.parse(requests[0][1].body.trim().split("\n")[2]);
  assert.equal(event.environment, "test");
  assert(!JSON.stringify(event).includes("user:secret"));
});
test("SIGTERM cierra el servidor antes de desconectar Prisma y se atiende una vez", async () => {
  const signals = new EventEmitter(),
    calls = [];
  let callback;
  installShutdown(
    {
      close: (cb) => {
        calls.push("close");
        callback = cb;
      },
      closeIdleConnections: () => {},
    },
    { $disconnect: async () => calls.push("disconnect") },
    () => calls.push("cleanup"),
    { signals },
  );
  signals.emit("SIGTERM");
  signals.emit("SIGINT");
  assert.deepEqual(calls, ["cleanup", "close"]);
  await callback();
  assert.deepEqual(calls, ["cleanup", "close", "disconnect"]);
});
