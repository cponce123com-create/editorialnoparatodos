import test from "node:test";
import assert from "node:assert/strict";
import { createFileCache, editionFileKey } from "./generated.js";
test("La caché comparte generación, limita memoria y renueva versiones y caducidad", async () => {
  let at = 0,
    calls = 0;
  const cache = createFileCache({
    maxBytes: 6,
    maxEntries: 2,
    ttl: 10,
    now: () => at,
  });
  const generate = async () => {
    calls++;
    return Buffer.from("abc");
  };
  await Promise.all([cache.get("a", generate), cache.get("a", generate)]);
  assert.equal(calls, 1);
  await cache.get("b", generate);
  await cache.get("c", generate);
  assert(cache.stats().bytes <= 6);
  assert.equal(cache.stats().entries, 2);
  await cache.get("a", generate);
  assert.equal(calls, 4);
  at = 11;
  await cache.get("a", generate);
  assert.equal(calls, 5);
  await assert.rejects(
    cache.get("error", async () => {
      throw Error("fallo");
    }),
  );
  assert.equal(cache.stats().pending, 0);
  const e = {
    workId: "libro",
    work: { updated: new Date(0) },
    updated: new Date(0),
    revision: 1,
  };
  assert.notEqual(
    editionFileKey(e, "pdf", "web"),
    editionFileKey({ ...e, revision: 2 }, "pdf", "web"),
  );
});
