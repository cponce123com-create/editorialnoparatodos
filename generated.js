export function createFileCache({
  maxBytes = 8 * 1024 * 1024,
  maxEntries = 16,
  ttl = 300000,
  maxPending = 8,
  now = Date.now,
} = {}) {
  const entries = new Map(),
    pending = new Map();
  let bytes = 0;
  function remove(key) {
    const old = entries.get(key);
    if (old) bytes -= old.buffer.length;
    entries.delete(key);
  }
  async function get(key, generate) {
    const found = entries.get(key);
    if (found && found.until > now()) {
      entries.delete(key);
      entries.set(key, found);
      return found.buffer;
    }
    if (found) remove(key);
    if (pending.has(key)) return pending.get(key);
    if (pending.size >= maxPending)
      throw Object.assign(
        new Error(
          "Hay varios archivos preparándose. Intenta de nuevo en unos segundos.",
        ),
        { codeHttp: 503 },
      );
    const task = Promise.resolve()
      .then(generate)
      .then((buffer) => {
        if (!Buffer.isBuffer(buffer))
          throw Error("El archivo generado debe ser binario");
        if (buffer.length <= maxBytes) {
          while (
            entries.size &&
            (entries.size >= maxEntries || bytes + buffer.length > maxBytes)
          )
            remove(entries.keys().next().value);
          entries.set(key, { buffer, until: now() + ttl });
          bytes += buffer.length;
        }
        return buffer;
      })
      .finally(() => pending.delete(key));
    pending.set(key, task);
    return task;
  }
  return {
    get,
    stats: () => ({ bytes, entries: entries.size, pending: pending.size }),
  };
}
export const files = createFileCache();
export const editionFileKey = (e, format, base) =>
  JSON.stringify([
    "edition",
    e.workId,
    e.work.updated,
    e.updated,
    e.revision,
    format,
    base,
  ]);
