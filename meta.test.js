import test from "node:test";
import assert from "node:assert/strict";
import { descriptionText } from "./meta.js";
test("La descripción se corta antes de la palabra que no cabe", () => {
  assert.equal(descriptionText("Uno dos tres", 8), "Uno dos");
  assert.equal(descriptionText("a".repeat(171)), "");
  assert.equal(descriptionText(" Un texto\n breve "), "Un texto breve");
  assert.equal(descriptionText("Uno dos", 7), "Uno dos");
  assert.equal(descriptionText("Uno dos tres", 7), "Uno dos");
});
