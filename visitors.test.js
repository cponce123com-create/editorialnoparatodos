import test from "node:test";
import assert from "node:assert/strict";
import { issueVisitor, validVisitor } from "./visitors.js";
test("La firma visitor detecta cambios y rotación de secreto", () => {
  const key = "secreto-de-prueba-que-tiene-32-bytes";
  const value = issueVisitor(key);
  assert(validVisitor(value, key));
  assert(!validVisitor(value, "otro-secreto-de-prueba-con-32-bytes"));
  assert(
    !validVisitor(value.slice(0, -1) + (value.endsWith("0") ? "1" : "0"), key),
  );
  assert(!validVisitor("identidad", key));
  assert(!validVisitor(null, key));
});
