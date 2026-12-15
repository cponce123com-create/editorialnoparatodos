import { readFileSync } from "node:fs";
import express from "express";
let manifest;
try {
  manifest = JSON.parse(readFileSync("public/assets/manifest.json", "utf8"));
} catch {}
export function assetTemplate(source) {
  if (!manifest) return source;
  let inserted = false;
  return source
    .replace(/<script src="(\/[^"]+)"><\/script>/g, (tag, path) => {
      if (path === "/boot.js")
        return '<script src="' + manifest.boot + '"></script>';
      if (!manifest.clientParts.includes(path)) return tag;
      if (inserted) return "";
      inserted = true;
      return '<script src="' + manifest.client + '"></script>';
    })
    .replace('href="/extra.css"', 'href="' + manifest.css + '"')
    .replace(
      'href="/cuervo.webp"',
      'href="' + manifest.aliases["/cuervo.webp"] + '"',
    )
    .replaceAll(
      'src="/cuervo.webp"',
      'src="' + manifest.aliases["/cuervo.webp"] + '"',
    )
    .replace(
      'src="/editorial.webp"',
      'src="' + manifest.aliases["/editorial.webp"] + '"',
    )
    .replace(
      'href="/app-192.png"',
      'href="' + manifest.aliases["/app-192.png"] + '"',
    );
}
export function assetRoutes(app) {
  if (!manifest) return;
  app.get("/sw.js", (_, s) =>
    s
      .set({ "Cache-Control": "no-cache", "Service-Worker-Allowed": "/" })
      .sendFile("public" + manifest.worker, { root: process.cwd() }),
  );
  app.use((r, s, next) => {
    const target = manifest.aliases[r.path];
    if (target && ["GET", "HEAD"].includes(r.method))
      return s.set("Cache-Control", "public, max-age=60").redirect(302, target);
    next();
  });
  app.use(
    "/assets",
    express.static("public/assets", {
      setHeaders(s, path) {
        s.set(
          "Cache-Control",
          /\.[a-f0-9]{16}\.[a-z0-9]+$/.test(path)
            ? "public, max-age=31536000, immutable"
            : "no-cache",
        );
      },
    }),
  );
}
