import { test, expect, describe, beforeEach } from "bun:test";
import { resetContracts, resetEntities } from "./helpers/db";
import { upsertContracts } from "../src/repo/contracts";
import { upsertEntities, topEntitiesByValue } from "../src/repo/entities";
import { searchAll } from "../src/repo/search";
import { riskByGeography } from "../src/analysis/society";
import type { Contract } from "../src/domain/contract";
import type { Entity } from "../src/domain/entity";

const mkC = (over: Partial<Contract>): Contract => ({
  id: "x", source: "t", publicationDate: "2025-01-01", signingDate: "2025-01-01",
  contractType: null, procedureType: "Ajuste Direto", contractingAuthority: "Câmara X",
  contractingAuthorityNif: null, contractor: "Empresa Y", contractorNif: null,
  objectDescription: "obj", cpv: null, valueEur: 100000, finalValueEur: null,
  priceChangeReason: null, executionLocation: null, raw: {}, ...over,
});
const mkE = (over: Partial<Entity>): Entity => ({
  id: "nif:1", nif: "1", name: "Ent", countryCode: "PT", country: "Portugal",
  numContracts: 1, asContractorCount: 0, asContractorValue: 0, asAuthorityCount: 0, asAuthorityValue: 0,
  source: "t", raw: {}, ...over,
});

describe("searchAll", () => {
  beforeEach(async () => { await resetContracts(); await resetEntities(); });

  test("encontra entidade por substring do nome (trigram)", async () => {
    await upsertEntities([
      mkE({ id: "nif:501", nif: "501234567", name: "Câmara Municipal de Lisboa", numContracts: 50 }),
      mkE({ id: "nif:502", nif: "502000000", name: "Junta de Freguesia de Sintra", numContracts: 10 }),
    ]);
    const r = await searchAll("lisboa");
    expect(r.entities.some((e) => e.name.includes("Lisboa"))).toBe(true);
    expect(r.entities.some((e) => e.name.includes("Sintra"))).toBe(false);
  });

  test("encontra contrato por full-text do objeto", async () => {
    await upsertContracts([
      mkC({ id: "c1", objectDescription: "Aquisição de ambulâncias para o hospital" }),
      mkC({ id: "c2", objectDescription: "Limpeza de jardins municipais" }),
    ]);
    const r = await searchAll("ambulâncias");
    expect(r.contracts.some((c) => c.id === "c1")).toBe(true);
    expect(r.contracts.some((c) => c.id === "c2")).toBe(false);
  });

  test("query com menos de 2 caracteres devolve vazio", async () => {
    const r = await searchAll("a");
    expect(r.entities.length + r.contracts.length).toBe(0);
  });
});

describe("topEntitiesByValue", () => {
  beforeEach(async () => { await resetEntities(); });

  test("ordena por valor como adjudicatário, desc", async () => {
    await upsertEntities([
      mkE({ id: "nif:a", nif: "100000001", name: "A", asContractorValue: 100 }),
      mkE({ id: "nif:b", nif: "100000002", name: "B", asContractorValue: 300 }),
      mkE({ id: "nif:c", nif: "100000003", name: "C", asContractorValue: 200 }),
    ]);
    const top = await topEntitiesByValue("contractor", 2);
    expect(top.map((t) => t.name)).toEqual(["B", "C"]);
  });
});

describe("riskByGeography", () => {
  beforeEach(async () => { await resetContracts(); });

  test("agrega por distrito, limpa multi-localização e exclui 'Portugal'", async () => {
    await upsertContracts([
      // 5 em Lisboa: 4 ajuste + 1 concurso → ajusteShare = 0.8
      mkC({ id: "g1", executionLocation: "Portugal, Lisboa, Lisboa", procedureType: "Ajuste Direto", valueEur: 50000 }),
      mkC({ id: "g2", executionLocation: "Portugal, Lisboa, Sintra", procedureType: "Ajuste Direto", valueEur: 50000 }),
      mkC({ id: "g3", executionLocation: "Portugal, Lisboa, Cascais", procedureType: "Ajuste Direto", valueEur: 50000 }),
      mkC({ id: "g4", executionLocation: "Portugal, Lisboa, Oeiras", procedureType: "Ajuste Direto", valueEur: 50000 }),
      // multi-localização: a primeira (Lisboa) é a que conta
      mkC({ id: "g5", executionLocation: "Portugal, Lisboa, Loures<BR/>Portugal, Porto, Porto", procedureType: "Concurso público", valueEur: 50000 }),
      // só "Portugal" → excluído
      mkC({ id: "g6", executionLocation: "Portugal", procedureType: "Ajuste Direto", valueEur: 50000 }),
    ]);
    const zones = await riskByGeography("district");
    const lisboa = zones.find((z) => z.district === "Lisboa");
    expect(lisboa).toBeDefined();
    expect(lisboa!.contractCount).toBe(5); // os 5 de Lisboa (g6 'Portugal' excluído)
    expect(Math.round(lisboa!.ajusteShare * 100)).toBe(80); // 4 de 5
    expect(lisboa!.riskScore).toBeGreaterThan(0);
    // nenhum distrito com tag HTML ou vazio
    expect(zones.every((z) => !z.district.includes("<") && z.district !== "" && z.district !== "Portugal")).toBe(true);
  });
});
