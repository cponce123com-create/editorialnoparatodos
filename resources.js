import { v2 as cloud } from "cloudinary";
import { files } from "./generated.js";
import { pageUsage } from "./public-cache.js";
import { runtime } from "./runtime.js";

const number = (n) => (Number.isFinite(n) && n >= 0 ? n : null);
export function usageReader(
  read = () => cloud.api.usage({ timeout: 8000 }),
  now = Date.now,
) {
  let latest, pending;
  return async function () {
    if (latest && latest.at + 300000 > now()) return latest;
    if (!pending)
      pending = Promise.resolve()
        .then(read)
        .then((data) => {
          latest = {
            at: now(),
            storage: number(data.storage?.usage),
            bandwidth: number(data.bandwidth?.usage),
            credits: number(data.credits?.usage),
            limit: number(data.credits?.limit),
          };
          return latest;
        })
        .catch(() => null)
        .finally(() => {
          pending = null;
        });
    return pending;
  };
}
export function resourceRoutes({ app, db, admin, limit }) {
  const usage = usageReader();
  app.get("/api/resources", admin, limit(20), async (_, s) => {
    const [sizes, media] = await Promise.all([
      db.$queryRaw`SELECT pg_database_size(current_database())::text AS bytes`.catch(
        () => null,
      ),
      process.env.CLOUDINARY_URL ? usage() : null,
    ]);
    const memory = process.memoryUsage();
    s.json({
      at: Date.now(),
      uptime: Math.floor(process.uptime()),
      rss: memory.rss,
      heap: memory.heapUsed,
      database: sizes ? number(Number(sizes[0].bytes)) : null,
      files: files.stats(),
      pages: pageUsage(),
      media,
      runtime: runtime.snapshot(),
    });
  });
}
