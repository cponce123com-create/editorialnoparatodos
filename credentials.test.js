import test from "node:test";
import assert from "node:assert/strict";
import { equalCredential } from "./credentials.js";
test("La comparación de credenciales acepta solo cadenas idénticas", () => {
  assert(equalCredential("hash:123", "hash:123"));
  assert(!equalCredential("hash:124", "hash:123"));
  assert(!equalCredential("corto", "mucho-más-largo"));
  assert(!equalCredential(null, "hash"));
  assert(!equalCredential("é", "e"));
});
