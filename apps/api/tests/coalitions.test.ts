import { test, expect, beforeEach } from "bun:test";
import { resetContracts } from "./helpers/db";
import { upsertContracts } from "../src/repo/contracts";
import { parseBaseContract } from "../src/sources/base-gov/parse";
import ring from "./fixtures/coalition-sample.json";
import signalsSample from "./fixtures/signals-sample.json";
import { detectCoalitions } from "../src/analysis/coalitions";

beforeEach(async () => {
  await resetContracts();
  await upsertContracts([...ring, ...signalsSample].map(parseBaseContract));
});

test("deteta o anel Alfa/Beta/Gama que partilha Rio Claro + Monte Alto", async () => {
  const r = await detectCoalitions();
  expect(r.length).toBe(1);
  expect(r[0].contractorCount).toBe(3);
  expect(r[0].authorityCount).toBe(2);
  expect(r[0].contractors.some((n) => n.includes("Alfa"))).toBe(true);
});

test("não inventa coligações onde só há um patrono partilhado", async () => {
  // signals-sample: Beta e Gama partilham só Vale Verde (1) — não forma coligação
  const r = await detectCoalitions();
  expect(r.every((c) => c.contractors.length >= 2 && c.authorityCount >= 2)).toBe(true);
});
