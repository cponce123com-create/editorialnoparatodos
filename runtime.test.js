import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { requestWindow } from "./runtime.js";
test("Las métricas descartan las respuestas antiguas y no incluyen rutas privadas", () => {
  let clock = 0;
  const metrics = requestWindow(20, () => clock);
  assert.equal(metrics.snapshot().api.p95, null);
  for (let i = 0; i <= 20; i++) {
    const res = new EventEmitter();
    res.statusCode = i === 0 || i === 20 ? 503 : 200;
    metrics.observe(
      { path: i === 20 ? "/catalog" : "/lector/privado" },
      res,
      () => {
        clock += i;
        res.emit("finish");
      },
    );
  }
  assert.deepEqual(metrics.snapshot(), {
    capacity: 20,
    api: { count: 20, errors: 1, p95: 19 },
    catalog: { count: 1, errors: 1, p95: 20 },
  });
});

test("El consumo de Cloudinary se limita a métricas, comparte solicitudes y tolera fallos", async () => {
  const { usageReader } = await import("./resources.js");
  let clock = 0,
    calls = 0;
  const read = usageReader(
    async () => {
      calls++;
      if (calls === 2) throw Error("Servicio no disponible");
      return {
        storage: { usage: 42 },
        credits: { usage: 2, limit: 15 },
        secret: "privado",
      };
    },
    () => clock,
  );
  const [a, b] = await Promise.all([read(), read()]);
  assert.deepEqual(a, b);
  assert.deepEqual(a, {
    at: 0,
    storage: 42,
    bandwidth: null,
    credits: 2,
    limit: 15,
  });
  assert.equal(await read(), a);
  assert.equal(calls, 1);
  clock = 300001;
  assert.equal(await read(), null);
  assert.equal((await read()).at, clock);
});
