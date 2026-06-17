import { describe, expect, test } from "bun:test";
import type { Lead } from "../src/analysis/leads";
import type { Signal } from "../src/analysis/signals";
import { compareQueueItems, computeBreakdown, finalScore } from "../src/maven/score";
import { discoveryToQueueItem, leadToQueueItem, signalToQueueItem } from "../src/maven/normalize";
import type { QueueItem } from "../src/maven/types";

function leadFixture(overrides: Partial<Lead> & Pick<Lead, "kind" | "id">): Lead {
  return {
    id: overrides.id,
    kind: overrides.kind,
    severity: overrides.severity ?? "medio",
    score: overrides.score ?? 50,
    title: overrides.title ?? "lead teste",
    entityId: overrides.entityId ?? "ENT1",
    entityName: overrides.entityName ?? "Entidade Teste",
    nif: overrides.nif ?? "500900900",
    matched: overrides.matched ?? "match",
    source: overrides.source ?? "test",
    similarity: overrides.similarity ?? 0.9,
    exposure: overrides.exposure ?? 0,
    detail: overrides.detail ?? "detalhe",
    url: overrides.url ?? null,
    verdict: overrides.verdict,
    confidence: overrides.confidence,
    reasoning: overrides.reasoning,
  };
}

function signalFixture(overrides: Partial<Signal> & Pick<Signal, "type" | "id">): Signal {
  return {
    id: overrides.id,
    type: overrides.type,
    severity: overrides.severity ?? "medio",
    score: overrides.score ?? 50,
    title: overrides.title ?? "sinal teste",
    description: overrides.description ?? "descrição",
    authority: overrides.authority ?? "Câmara Municipal",
    contractor: overrides.contractor ?? null,
    contractCount: overrides.contractCount ?? 3,
    totalValue: overrides.totalValue ?? 100_000,
    contractIds: overrides.contractIds ?? [],
  };
}

describe("maven score", () => {
  test("lead sancao alto com 1M€ > lead lei medio", () => {
    const sancao = leadToQueueItem(
      leadFixture({
        id: "sancao:ENT1:S1",
        kind: "sancao",
        severity: "alto",
        score: 80,
        exposure: 1_000_000,
        verdict: "provavel",
      }),
    );
    const lei = leadToQueueItem(
      leadFixture({
        id: "lei:ENT2",
        kind: "lei",
        severity: "medio",
        score: 30,
        exposure: 10_000,
      }),
    );
    expect(sancao.score).toBeGreaterThan(lei.score);
  });

  test("signal fracionamento alto > signal concentracao baixo", () => {
    const alto = signalToQueueItem(
      signalFixture({
        id: "pair1",
        type: "fracionamento",
        severity: "alto",
        score: 75,
        totalValue: 500_000,
      }),
    );
    const baixo = signalToQueueItem(
      signalFixture({
        id: "pair2",
        type: "concentracao",
        severity: "baixo",
        score: 20,
        totalValue: 10_000,
      }),
    );
    expect(alto.score).toBeGreaterThan(baixo.score);
  });

  test("discovery q=0.001 > discovery q=0.05", () => {
    const strong = discoveryToQueueItem({
      id: "p1",
      x_id: "x1",
      y_id: "y1",
      n_obs: 120,
      r_diff: 0.42,
      q_value: 0.001,
      result: { xLabel: "Indicador A", yLabel: "Indicador B" },
    });
    const weak = discoveryToQueueItem({
      id: "p2",
      x_id: "x2",
      y_id: "y2",
      n_obs: 80,
      r_diff: 0.15,
      q_value: 0.05,
      result: { xLabel: "Indicador C", yLabel: "Indicador D" },
    });
    expect(strong.score).toBeGreaterThan(weak.score);
  });

  test("verdict coincidencia penaliza vs provavel", () => {
    const provavel = computeBreakdown({
      kind: "lead",
      payloadKind: "sancao",
      base: 50,
      severity: "alto",
      confidenceKind: "provavel",
      verdict: "provavel",
    });
    const coincidencia = computeBreakdown({
      kind: "lead",
      payloadKind: "sancao",
      base: 50,
      severity: "alto",
      confidenceKind: "provavel",
      verdict: "coincidencia",
    });
    expect(finalScore(provavel)).toBeGreaterThan(finalScore(coincidencia));
    expect(provavel.confidence - coincidencia.confidence).toBe(25);
  });

  test("finalScore caps at 100 and compareQueueItems sorts score desc then id asc", () => {
    const huge = finalScore({
      base: 90,
      severity: 30,
      exposure: 20,
      recency: 10,
      confidence: 30,
      kind: 25,
    });
    expect(huge).toBe(100);

    const lowA: QueueItem = {
      ...signalToQueueItem(signalFixture({ id: "z", type: "fracionamento" })),
      score: 50,
    };
    const lowB: QueueItem = {
      ...signalToQueueItem(signalFixture({ id: "a", type: "fracionamento" })),
      score: 50,
    };
    const high: QueueItem = {
      ...signalToQueueItem(signalFixture({ id: "top", type: "fracionamento" })),
      score: 60,
    };
    expect(compareQueueItems(high, lowA)).toBeLessThan(0);
    expect(compareQueueItems(lowB, lowA)).toBeLessThan(0);
    expect([lowA, lowB, high].sort(compareQueueItems).map((i) => i.id)).toEqual([
      "signal:fracionamento:top",
      "signal:fracionamento:a",
      "signal:fracionamento:z",
    ]);
  });
});
