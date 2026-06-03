import { test, expect, beforeEach } from "bun:test";
import { resetContracts, resetMunicipalities } from "./helpers/db";
import { upsertContracts } from "../src/repo/contracts";
import { parseBaseContract } from "../src/sources/base-gov/parse";
import sample from "./fixtures/signals-sample.json";
import { impactByMunicipality, spendingForecast } from "../src/analysis/society";

beforeEach(async () => {
  await resetContracts();
  await resetMunicipalities();
  await upsertContracts(sample.map(parseBaseContract));
});

test("impactByMunicipality calcula per capita e índice de tensão", async () => {
  const r = await impactByMunicipality();
  const vv = r.find((m) => m.name === "Vale Verde");
  expect(vv).toBeDefined();
  expect(vv!.totalSpending).toBeGreaterThan(0);
  expect(vv!.perCapita).toBeGreaterThan(0);
  expect(vv!.tensionIndex).toBeGreaterThan(0);
  // Vale Verde (mais ajustes + sinais) deve ter tensão >= Serra Alta
  const sa = r.find((m) => m.name === "Serra Alta")!;
  expect(vv!.tensionIndex).toBeGreaterThanOrEqual(sa.tensionIndex);
});

test("spendingForecast devolve histórico + previsão", async () => {
  const f = await spendingForecast(6);
  expect(f.some((p) => p.kind === "history")).toBe(true);
  expect(f.filter((p) => p.kind === "forecast").length).toBe(6);
});
