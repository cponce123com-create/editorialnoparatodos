// Ventana por proceso. Nunca se almacenan URL, parámetros, cuentas ni cuerpos.
export function requestWindow(capacity = 500, now = () => performance.now()) {
  const samples = [];
  let cursor = 0;
  return {
    observe(req, res, next) {
      const start = now(),
        catalog = req.path === "/catalog";
      res.once("finish", () => {
        samples[cursor] = {
          ms: now() - start,
          failed: res.statusCode >= 500,
          catalog,
        };
        cursor = (cursor + 1) % capacity;
      });
      next();
    },
    snapshot() {
      function summary(entries) {
        const times = entries.map((e) => e.ms).sort((a, b) => a - b);
        return {
          count: times.length,
          errors: entries.filter((e) => e.failed).length,
          p95: times.length
            ? Math.round(times[Math.ceil(times.length * 0.95) - 1])
            : null,
        };
      }
      return {
        capacity,
        api: summary(samples),
        catalog: summary(samples.filter((e) => e.catalog)),
      };
    },
  };
}
export const runtime = requestWindow();
