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
