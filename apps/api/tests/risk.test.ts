/**
 * Testes unitários para análise/risk.ts — funções PURAS, sem DB.
 *
 * Corre com:  bun test apps/api/tests/risk.test.ts
 */

import { describe, it, expect } from "bun:test";
import { computeRiskScore, projectSeasonal } from "../src/analysis/risk";

// ---------------------------------------------------------------------------
// computeRiskScore
// ---------------------------------------------------------------------------

describe("computeRiskScore", () => {
  it("devolve 0 quando count=0", () => {
    expect(computeRiskScore({ count: 0, recentCount: 0, avgSeverity: 0 }, 100)).toBe(0);
  });

  it("devolve 0 quando maxCount=0", () => {
    expect(computeRiskScore({ count: 10, recentCount: 5, avgSeverity: 5 }, 0)).toBe(0);
  });

  it("devolve 100 para região com frequência máxima + recência total + severidade máxima", () => {
    // freqNorm=1 → 40pts, recencyRatio=1 → 40pts, sevNorm=1 (10/10) → 20pts = 100
    const score = computeRiskScore({ count: 100, recentCount: 100, avgSeverity: 10 }, 100);
    expect(score).toBe(100);
  });

  it("score parcial: só frequência máxima, sem recência nem severidade", () => {
    // freqNorm=1→40 + 0 + 0 = 40
    const score = computeRiskScore({ count: 100, recentCount: 0, avgSeverity: 0 }, 100);
    expect(score).toBe(40);
  });

  it("score parcial: só recência total, frequência baixa, sem severidade", () => {
    // freqNorm=0.1→4 + recencyRatio=1→40 + 0 = 44
    const score = computeRiskScore({ count: 10, recentCount: 10, avgSeverity: 0 }, 100);
    expect(score).toBe(44);
  });

  it("não ultrapassa 100 mesmo com valores extremos", () => {
    const score = computeRiskScore({ count: 9999, recentCount: 9999, avgSeverity: 100 }, 9999);
    expect(score).toBeLessThanOrEqual(100);
  });

  it("resultado é sempre >= 0", () => {
    const score = computeRiskScore({ count: 1, recentCount: 0, avgSeverity: -5 }, 1000);
    expect(score).toBeGreaterThanOrEqual(0);
  });

  it("região com metade da frequência máxima + metade recente + severidade média", () => {
    // freqNorm=0.5→20 + recencyRatio=0.5→20 + sevNorm=0.5→10 = 50
    const score = computeRiskScore({ count: 50, recentCount: 25, avgSeverity: 5 }, 100);
    expect(score).toBe(50);
  });

  it("severidade é capped a 10 (sevNorm não excede 1)", () => {
    const scoreHigh = computeRiskScore({ count: 10, recentCount: 0, avgSeverity: 20 }, 10);
    const scoreCap  = computeRiskScore({ count: 10, recentCount: 0, avgSeverity: 10 }, 10);
    expect(scoreHigh).toBe(scoreCap);
  });
});

// ---------------------------------------------------------------------------
// projectSeasonal
// ---------------------------------------------------------------------------

describe("projectSeasonal", () => {
  // Médias sazonais: uniformes, 5 ocorrências por mês
  const flat12 = Array(12).fill(5) as number[];
  const zero12 = Array(12).fill(0) as number[];

  it("devolve o número correcto de pontos", () => {
    const out = projectSeasonal(flat12, 0, 6, "2024-06");
    expect(out.length).toBe(6);
  });

  it("todos os pontos têm kind='forecast'", () => {
    const out = projectSeasonal(flat12, 0, 3, "2024-12");
    expect(out.every((p) => p.kind === "forecast")).toBe(true);
  });

  it("avança o mês correctamente, incluindo mudança de ano", () => {
    const out = projectSeasonal(flat12, 0, 3, "2024-11");
    expect(out[0].month).toBe("2024-12");
    expect(out[1].month).toBe("2025-01");
    expect(out[2].month).toBe("2025-02");
  });

  it("sem tendência, valor = média sazonal do mês", () => {
    // Janeiro (índice 0) = 5
    const out = projectSeasonal(flat12, 0, 1, "2024-12");
    expect(out[0].month).toBe("2025-01");
    expect(out[0].value).toBe(5);
  });

  it("tendência positiva aumenta os valores ao longo do tempo", () => {
    const out = projectSeasonal(flat12, 1, 6, "2024-06");
    for (let i = 1; i < out.length; i++) {
      // cada mês seguinte tem tendência acumulada k*1 vs (k-1)*1
      expect(out[i].value).toBeGreaterThan(out[i - 1].value);
    }
  });

  it("valores nunca ficam abaixo de 0 (mesmo com tendência muito negativa)", () => {
    const out = projectSeasonal(flat12, -100, 6, "2024-06");
    expect(out.every((p) => p.value >= 0)).toBe(true);
  });

  it("com médias zero e tendência zero, todos os valores são 0", () => {
    const out = projectSeasonal(zero12, 0, 4, "2024-06");
    expect(out.every((p) => p.value === 0)).toBe(true);
  });

  it("devolve array vazio se months=0", () => {
    const out = projectSeasonal(flat12, 0, 0, "2024-06");
    expect(out.length).toBe(0);
  });

  it("month tem formato YYYY-MM", () => {
    const out = projectSeasonal(flat12, 0, 12, "2024-01");
    for (const p of out) {
      expect(p.month).toMatch(/^\d{4}-\d{2}$/);
    }
  });

  it("values são arredondados a 1 casa decimal", () => {
    // trend 0.15 → valor em múltiplos de 0.1
    const out = projectSeasonal(flat12, 0.15, 1, "2024-06");
    const decimals = out[0].value.toString().split(".")[1]?.length ?? 0;
    expect(decimals).toBeLessThanOrEqual(1);
  });
});
