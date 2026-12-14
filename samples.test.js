import test from "node:test";
import assert from "node:assert/strict";
import { validateSample, publicText, readingFields } from "./samples.js";
test("La muestra es explícita, tiene límite y nunca reutiliza el original", () => {
  assert.throws(() => validateSample(""), /muestra/);
  assert.throws(() => validateSample("palabra ".repeat(1501)), /1.500/);
  assert.equal(
    validateSample("palabra ".repeat(1500)).split(/\s+/).length,
    1500,
  );
  const w = {
    cents: 100,
    content: "SECRETO",
    articleHtml: "<p>SECRETO</p>",
    sampleText: "Vista",
    state: "PUBLISHED",
    featured: true,
    score: 5,
    scheduled: new Date(),
  };
  assert.deepEqual(publicText(w), { content: "Vista", articleHtml: null });
  assert.deepEqual(publicText({ ...w, sampleText: "" }), {
    content: "",
    articleHtml: null,
  });
  assert.equal(
    publicText({ ...w, sampleText: "palabra ".repeat(1501) }).content,
    "",
  );
  const result = readingFields(w);
  for (const k of ["score", "scheduled", "state", "featured", "sampleText"])
    assert(!(k in result));
  assert(!JSON.stringify(result).includes("SECRETO"));
  assert.equal(publicText({ ...w, cents: 0 }).content, "SECRETO");
});
