const version = "npt-offline-3";
const shell = [
  "/offline.html",
  "/offline.js",
  "/events.js",
  "/offline.css",
  "/cuervo.webp",
];
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(version)
      .then((c) => c.addAll(shell))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (e) =>
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys())
        if (k.startsWith("npt-offline-") && k !== version)
          await caches.delete(k);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (e) => {
  const r = e.request,
    u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  if (shell.includes(u.pathname) && !u.search) {
    e.respondWith(
      caches.open(version).then(async (c) => (await c.match(r)) || fetch(r)),
    );
  } else if (
    r.mode === "navigate" &&
    /^\/(?:$|revista$|blog$|catalogo$|editorial$|publicar$|herramientas$|autores$|convocatorias$|obra\/|autor\/)/.test(
      u.pathname,
    )
  ) {
    e.respondWith(
      fetch(r, { cache: "no-store" })
        .then((response) => {
          if (response.status >= 500) throw Error("Servicio no disponible");
          return response;
        })
        .catch(() =>
          caches.open(version).then((c) => c.match("/offline.html")),
        ),
    );
  }
});
