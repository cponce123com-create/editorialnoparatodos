const entries = new Map();
const lifetime = 60000,
  maxBytes = 16 * 1024 * 1024;
let generation = 0,
  bytes = 0;
export function invalidatePages() {
  generation++;
  entries.clear();
  bytes = 0;
}
export const publicationChanges = {
  query: {
    async $allOperations({ model, operation, args, query }) {
      const value = await query(args);
      if (
        ["Work", "Edition", "User"].includes(model) &&
        /^(create|update|delete|upsert)/.test(operation)
      )
        invalidatePages();
      return value;
    },
  },
};
export function afterWrite(req, res, next) {
  const started = generation;
  // Las consultas de una transacción pueden terminar antes del commit.
  if (req.method === "POST")
    res.once("finish", () => {
      if (started !== generation) invalidatePages();
    });
  next();
}
function remove(key) {
  const old = entries.get(key);
  if (old) {
    bytes -= old.size;
    entries.delete(key);
  }
}
const policy = "public, max-age=0, s-maxage=60";
export function cachedPage(req, res, next) {
  const key = req.originalUrl,
    entry = entries.get(key);
  if (entry && Date.now() < entry.expires)
    return res.set("Cache-Control", policy).type(entry.type).send(entry.body);
  remove(key);
  res.locals.page = { key, generation };
  next();
}
export function sendPage(res, body) {
  const page = res.locals.page;
  if (!page || res.statusCode !== 200) return res.send(body);
  res.set("Cache-Control", policy);
  const size = Buffer.byteLength(body) + Buffer.byteLength(page.key);
  if (size <= maxBytes && page.generation === generation) {
    remove(page.key);
    while (entries.size >= 200 || bytes + size > maxBytes)
      remove(entries.keys().next().value);
    entries.set(page.key, {
      body,
      type: res.get("Content-Type") || "html",
      size,
      expires: Date.now() + lifetime,
    });
    bytes += size;
  }
  // Express calcula el ETag y procesa If-None-Match en ambas rutas.
  return res.send(body);
}

export function pageUsage() {
  return { entries: entries.size, bytes, maxBytes };
}
