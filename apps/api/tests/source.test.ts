import { test, expect } from "bun:test";
import { join } from "node:path";
import { fileJsonSource } from "../src/sources/base-gov/source";

test("fileJsonSource itera os registos do ficheiro", async () => {
  const src = fileJsonSource(join(import.meta.dir, "fixtures/base-sample.json"));
  const out = [];
  for await (const r of src.records()) out.push(r);
  expect(out.length).toBe(5);
  expect(String(out[0].idcontrato)).toBe("1");
});
