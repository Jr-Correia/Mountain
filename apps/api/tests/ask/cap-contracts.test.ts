import { test, expect, beforeEach } from "bun:test";
import { resetContracts, resetAmendments, resetAnnouncements, resetMunicipalities } from "../helpers/db";
import { upsertContracts } from "../../src/repo/contracts";
import { parseBaseContract } from "../../src/sources/base-gov/parse";
import sample from "../fixtures/signals-sample.json";
import { sinais } from "../../src/ask/capabilities/signals";
import { coligacoes } from "../../src/ask/capabilities/coalitions";
import { riscoGeografia, impactoMunicipio } from "../../src/ask/capabilities/society";

beforeEach(async () => {
  await resetContracts(); await resetAmendments(); await resetAnnouncements();
  await resetMunicipalities();
  await upsertContracts(sample.map(parseBaseContract));
});

test("sinais: total bate com getSignals (8) e tem fontes", async () => {
  const r = await sinais.run({});
  const s = r.summary as any;
  expect(s.total).toBe(8);
  expect(r.sources.length).toBeGreaterThan(0);
  expect(r.viz.kind).toBe("bar");
});

test("sinais: filtro por tipo reduz o conjunto", async () => {
  const r = await sinais.run({ tipo: "fracionamento" });
  const s = r.summary as any;
  expect(s.total).toBeLessThan(8);
});

test("coligacoes: estrutura coerente", async () => {
  const r = await coligacoes.run({});
  expect(typeof (r.summary as any).total).toBe("number");
  expect(r.viz.kind).toBe("network");
});

test("risco_geografia e impacto_municipio devolvem estrutura", async () => {
  expect((await riscoGeografia.run({})).viz.kind).toBe("bar");
  expect((await impactoMunicipio.run({})).viz.kind).toBe("bar");
});
