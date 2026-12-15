import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
function workspace() {
  const { window: w } = new JSDOM("<main></main>", {
    runScripts: "outside-only",
    url: "https://example.org/",
  });
  w.eval(
    'const url=w=>"/obra/"+w.id;' +
      readFileSync("public/management.js", "utf8"),
  );
  return w;
}
test("Actividad diaria incluye los días sin eventos y respeta la medianoche peruana", () => {
  const w = workspace();
  try {
    const main = w.document.querySelector("main");
    main.innerHTML = w.activityChart(
      [
        { day: "2026-12-15", _sum: { reads: 4, downloads: 2 } },
        { day: "2026-12-08", _sum: { reads: 10, downloads: 1 } },
      ],
      7,
      Date.parse("2026-12-16T03:00:00Z"),
    );
    assert.equal(main.querySelectorAll("tbody tr").length, 7);
    assert.equal(main.querySelector("tbody td").textContent, "2026-12-15");
    assert.match(
      main.querySelector(".activityKey").textContent,
      /Lecturas · 4Descargas · 2/,
    );
  } finally {
    w.close();
  }
});
test("El CSV conserva comillas, neutraliza fórmulas y solo enlaza obras publicadas", () => {
  const w = workspace();
  try {
    const work = {
      title: '=SUM("a")',
      author: { name: "Ana" },
      kind: "Libro",
      state: "DRAFT",
      id: "uno",
    };
    const csv = w.worksCSV([work, { ...work, state: "PUBLISHED", id: "dos" }]);
    assert(csv.includes(`"'=SUM(""a"")"`));
    assert(!csv.includes("/obra/uno"));
    assert(csv.includes("https://example.org/obra/dos"));
  } finally {
    w.close();
  }
});
