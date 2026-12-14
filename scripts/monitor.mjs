const url = process.env.PUBLIC_URL;
if (!url || !URL.canParse(url)) throw Error("Configura PUBLIC_URL");
for (const path of ["/healthz", "/readyz"]) {
  const start = performance.now(),
    r = await fetch(new URL(path, url), { signal: AbortSignal.timeout(30000) });
  if (!r.ok || !(await r.json()).ok) throw Error("Servicio no disponible");
  console.log(path, Math.round(performance.now() - start) + " ms");
}
