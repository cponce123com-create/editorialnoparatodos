import test from "node:test";
import assert from "node:assert/strict";
import { sitemapEntries, sitemapXML } from "./sitemap.js";
test("El sitemap limita URLs, actualiza autores e incluye fechas de páginas fijas", () => {
  const works = Array.from({ length: 50000 }, (_, i) => ({
    id: String(i),
    authorId: "autor",
    updated: new Date("2026-12-14"),
  }));
  const entries = sitemapEntries(works, ["/"], "2026-12-01T00:00:00.000Z");
  assert.equal(entries.length, 50000);
  assert.deepEqual(entries[0], ["/", "2026-12-01T00:00:00.000Z"]);
  assert.equal(entries.filter((x) => x[0] === "/autor/autor").length, 1);
  const xml = sitemapXML(entries.slice(0, 2), "https://example.test", (s) => s);
  assert(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.equal((xml.match(/<lastmod>/g) || []).length, 2);
});
