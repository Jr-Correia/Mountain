import { describe, expect, test } from "bun:test";
import type { Lead } from "../src/analysis/leads";
import type { Signal } from "../src/analysis/signals";
import {
  discoveryBaseFromQ,
  discoveryToQueueItem,
  hypothesisPairToDiscoveryLite,
  leadToQueueItem,
  signalToQueueItem,
  type HypothesisPairDiscoveryRow,
} from "../src/maven/normalize";

function signalFixture(overrides: Partial<Signal> & Pick<Signal, "type" | "id">): Signal {
  return {
    id: overrides.id,
    type: overrides.type,
    severity: overrides.severity ?? "medio",
    score: overrides.score ?? 50,
    title: overrides.title ?? "Fracionamento detectado",
    description: overrides.description ?? "Vários ajustes abaixo do limiar",
    authority: overrides.authority ?? "Câmara Municipal de Teste",
    contractor: overrides.contractor ?? "Fornecedor 123456789, Lda",
    contractCount: overrides.contractCount ?? 4,
    totalValue: overrides.totalValue ?? 250_000,
    contractIds: overrides.contractIds ?? ["C1", "C2"],
  };
}

function leadFixture(overrides: Partial<Lead> & Pick<Lead, "kind" | "id">): Lead {
  return {
    id: overrides.id,
    kind: overrides.kind,
    severity: overrides.severity ?? "alto",
    score: overrides.score ?? 75,
    title: overrides.title ?? "Lead teste",
    entityId: overrides.entityId ?? "ENT1",
    entityName: overrides.entityName ?? "Empresa Teste",
    nif: overrides.nif ?? "500900900",
    matched: overrides.matched ?? "externo",
    source: overrides.source ?? "OpenSanctions",
    similarity: overrides.similarity ?? 0.88,
    exposure: overrides.exposure ?? 120_000,
    detail: overrides.detail ?? "cruzamento de teste",
    url: overrides.url ?? null,
    verdict: overrides.verdict,
  };
}

describe("maven normalize", () => {
  test("signalToQueueItem — id, NIF, foundry, sources", () => {
    const item = signalToQueueItem(signalFixture({ id: "auth:foo", type: "fracionamento" }));
    expect(item.id).toBe("signal:fracionamento:auth:foo");
    expect(item.kind).toBe("signal");
    expect(item.entityNif).toBe("123456789");
    expect(item.foundryType).toBe("entidade");
    expect(item.foundryId).toBe("123456789");
    expect(item.sources).toEqual([
      { kind: "signal", id: "auth:foo", label: "Fracionamento detectado" },
    ]);
    expect(item.payloadKind).toBe("fracionamento");
    expect(item.score).toBeGreaterThan(0);
  });

  test("leadToQueueItem — id, confidence exato vs provavel, foundry", () => {
    const exato = leadToQueueItem(leadFixture({ id: "lei:ENT1", kind: "lei", similarity: null }));
    expect(exato.id).toBe("lead:lei:lei:ENT1");
    expect(exato.confidenceKind).toBe("exato");
    expect(exato.foundryType).toBe("entidade");
    expect(exato.foundryId).toBe("500900900");

    const provavel = leadToQueueItem(leadFixture({ id: "sancao:ENT1:S1", kind: "sancao" }));
    expect(provavel.id).toBe("lead:sancao:sancao:ENT1:S1");
    expect(provavel.confidenceKind).toBe("provavel");
  });

  test("leadToQueueItem — verdict afecta score", () => {
    const base = leadFixture({
      id: "sancao:ENT1:S1",
      kind: "sancao",
      severity: "medio",
      score: 30,
      exposure: 0,
      verdict: "incerto",
    });
    const bumped = leadFixture({
      id: "sancao:ENT1:S1",
      kind: "sancao",
      severity: "medio",
      score: 30,
      exposure: 0,
      verdict: "provavel",
    });
    const penalized = leadFixture({
      id: "sancao:ENT1:S1",
      kind: "sancao",
      severity: "medio",
      score: 30,
      exposure: 0,
      verdict: "coincidencia",
    });
    expect(leadToQueueItem(bumped).score).toBeGreaterThan(leadToQueueItem(base).score);
    expect(leadToQueueItem(base).score).toBeGreaterThan(leadToQueueItem(penalized).score);
  });

  test("discoveryToQueueItem — id, summary, relate link", () => {
    const item = discoveryToQueueItem({
      id: "pair:lisboa:monthly:x:y",
      x_id: "ind.pop",
      y_id: "ind.emp",
      n_obs: 96,
      r_diff: 0.381,
      q_value: 0.002,
      result: { xLabel: "População", yLabel: "Emprego" },
    });
    expect(item.id).toBe("discovery:pair:lisboa:monthly:x:y");
    expect(item.kind).toBe("discovery");
    expect(item.summary).toContain("r_diff=0.381");
    expect(item.summary).toContain("n=96");
    expect(item.sources[0]?.href).toBe("/relacionar?x=ind.pop&y=ind.emp");
    expect(item.title).toBe("População ↔ Emprego");
  });

  test("discoveryBaseFromQ — stronger for smaller q", () => {
    expect(discoveryBaseFromQ(0.001)).toBeGreaterThan(discoveryBaseFromQ(0.05));
    expect(discoveryBaseFromQ(0.001)).toBe(30);
  });

  test("hypothesisPairToDiscoveryLite maps listDiscoveries row shape", () => {
    const row: HypothesisPairDiscoveryRow = {
      id: "pair:geo:time:x|y",
      x_id: "x_id",
      y_id: "y_id",
      n_obs: 42,
      r_diff: 0.55,
      q_value: 0.01,
      result: { xLabel: "X nome", yLabel: "Y nome", xSource: "ine.pop", ySource: "ine.emp" },
    };
    const lite = hypothesisPairToDiscoveryLite(row);
    expect(lite).toEqual({
      id: "pair:geo:time:x|y",
      x_id: "x_id",
      y_id: "y_id",
      n_obs: 42,
      r_diff: 0.55,
      q_value: 0.01,
      result: { xLabel: "X nome", yLabel: "Y nome", xSource: "ine.pop", ySource: "ine.emp" },
    });
    const item = discoveryToQueueItem(lite);
    expect(item.id).toBe("discovery:pair:geo:time:x|y");
  });
});
