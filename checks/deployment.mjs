import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const expected = JSON.parse(
  await readFile("public/assets/manifest.json", "utf8"),
);
const base =
  process.env.PUBLIC_URL || "https://editorialnoparatodos.onrender.com";
let actual;
for (let i = 0; i < 18; i++) {
  try {
    const r = await fetch(
      base + "/assets/manifest.json?revision=" + expected.build + "-" + i,
      { signal: AbortSignal.timeout(20000) },
    );
    if (r.ok) {
      actual = await r.json();
      if (actual.build === expected.build) break;
    }
  } catch {}
  await new Promise((r) => setTimeout(r, 10000));
}
assert.equal(
  actual?.build,
  expected.build,
  "Render todavía no sirve esta compilación",
);
for (const path of [
  expected.client,
  expected.boot,
  expected.css,
  expected.worker,
]) {
  const r = await fetch(base + path, { signal: AbortSignal.timeout(30000) });
  assert(r.ok);
  assert.match(r.headers.get("cache-control") || "", /immutable/);
  assert(
    Buffer.from(await r.arrayBuffer()).equals(await readFile("public" + path)),
  );
}
const worker = await fetch(base + "/sw.js");
assert(
  Buffer.from(await worker.arrayBuffer()).equals(
    await readFile("public" + expected.worker),
  ),
);
for (const path of ["/healthz", "/readyz"]) {
  const r = await fetch(base + path);
  assert(r.ok);
  assert((await r.json()).ok);
}
for (const path of [
  "/api/launch",
  "/api/panel",
  "/api/ledger",
  "/api/control",
  "/api/front",
  "/api/agreements",
]) {
  const r = await fetch(base + path);
  assert([401, 403].includes(r.status));
}
console.log(
  "Compilación publicada, caché inmutable, servicio y permisos verificados",
  expected.build,
);

const catalog = await fetch(base + "/api/catalog", {
  signal: AbortSignal.timeout(20000),
});
assert(catalog.ok);
const { google, emailRecovery, works } = await catalog.json();
assert(Array.isArray(works));
assert.equal(typeof google, "boolean");
assert.equal(typeof emailRecovery, "boolean");
console.log(
  "Configuración pública detectada (no acredita entrega ni inicio de sesión)",
  { google, emailRecovery },
);
for (const route of ["/blog", "/revista"]) {
  const page = await fetch(base + route, {
    signal: AbortSignal.timeout(20000),
  });
  assert(page.ok);
  assert(
    (await page.text()).includes('rel="canonical" href="' + base + '/blog"'),
  );
}
