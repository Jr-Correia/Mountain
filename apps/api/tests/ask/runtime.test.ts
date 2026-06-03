import { test, expect } from "bun:test";
import { getRegistry } from "../../src/ask/runtime";

test("getRegistry regista as 7 capacidades v1", () => {
  const ids = getRegistry().list().map((c) => c.id).sort();
  expect(ids).toContain("redes_decisor_beneficiario");
  expect(ids).toContain("quem_governava");
  expect(ids).toContain("sinais");
  expect(ids.length).toBe(7);
});
