export function sitemapEntries(works, fixed, modified) {
  const urls = new Map(fixed.map((path) => [path, modified]));
  for (const w of works) {
    const author = "/autor/" + w.authorId;
    const date = w.updated.toISOString();
    if (!urls.has(author) || urls.get(author) < date) urls.set(author, date);
    urls.set("/obra/" + w.id, date);
  }
  return [...urls].slice(0, 50000);
}
export function sitemapXML(entries, base, escape) {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    entries
      .map(
        ([path, date]) =>
          "<url><loc>" +
          escape(base + path) +
          "</loc><lastmod>" +
          date +
          "</lastmod></url>",
      )
      .join("") +
    "</urlset>"
  );
}
