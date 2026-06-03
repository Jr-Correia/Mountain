import { test, expect, beforeEach } from "bun:test";
import { resetContracts, resetAmendments, resetAnnouncements, seedTestGovernment } from "../helpers/db";
import { upsertContracts } from "../../src/repo/contracts";
import { parseBaseContract } from "../../src/sources/base-gov/parse";
import sample from "../fixtures/signals-sample.json";
import { detectCoalitions } from "../../src/analysis/coalitions";
import { decisorBeneficiario } from "../../src/ask/capabilities/decisor-beneficiario";

beforeEach(async () => {
  await resetContracts(); await resetAmendments(); await resetAnnouncements();
  await upsertContracts(sample.map(parseBaseContract));
  await seedTestGovernment();
});

test("filtro temporal amplo = sem filtro", async () => {
  const all = await detectCoalitions(2);
  const wide = await detectCoalitions(2, { from: "1900-01-01", to: "2100-01-01" });
  expect(wide.length).toBe(all.length);
});

test("janela impossível devolve vazio", async () => {
  const none = await detectCoalitions(2, { from: "1900-01-01", to: "1900-01-02" });
  expect(none.length).toBe(0);
});

test("redes_decisor_beneficiario resolve o governo e devolve anéis na janela", async () => {
  const r = await decisorBeneficiario.run({ governo: "gov-test" });
  const s = r.summary as any;
  expect(s.governo).toBe("Governo de Teste");
  expect(Array.isArray(s.top)).toBe(true);
  expect(r.notes?.[0]).toContain("PISTA");
});

test("redes_decisor_beneficiario com governo inexistente avisa", async () => {
  const r = await decisorBeneficiario.run({ governo: "inexistente-xyz" });
  expect((r.summary as any).governo).toBeNull();
  expect(r.notes?.[0]).toContain("Não encontrei");
});
