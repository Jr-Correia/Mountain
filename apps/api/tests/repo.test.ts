import { test, expect, beforeEach } from "bun:test";
import { resetContracts } from "./helpers/db";
import { upsertContracts, searchContracts, countContracts, getContract, statsByProcedure } from "../src/repo/contracts";
import { parseBaseContract } from "../src/sources/base-gov/parse";
import sample from "./fixtures/base-sample.json";

beforeEach(async () => {
  await resetContracts();
  await upsertContracts(sample.map(parseBaseContract));
});

test("upsert é idempotente", async () => {
  await upsertContracts(sample.map(parseBaseContract));
  expect(await countContracts({})).toBe(5);
});

test("critério de sucesso: ajustes diretos > 50k em 2024 do Município de Exemplo", async () => {
  const rows = await searchContracts({
    procedureType: "Ajuste Direto",
    contractingAuthority: "Município de Exemplo",
    minValue: 50000,
    dateFrom: "2024-01-01",
    dateTo: "2024-12-31",
  });
  expect(rows.map((r) => r.id)).toEqual(["1"]);
});

test("getContract devolve um contrato e null quando não existe", async () => {
  expect((await getContract("1"))?.objectDescription).toBe("Manutenção de jardins");
  expect(await getContract("999")).toBeNull();
});

test("statsByProcedure agrega por tipo de procedimento", async () => {
  const stats = await statsByProcedure({});
  const ad = stats.find((s: any) => s.procedure_type === "Ajuste Direto");
  expect(ad.count).toBe(4);
});
