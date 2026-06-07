import { describe, expect, it } from "bun:test";
import { benjaminiHochberg, fisherPValue, normalCdf } from "../src/analysis/stats";
import { pValueFromCorrelate } from "../src/analysis/loop-pvalue";
import { canonicalPairId, selectLoopPairs } from "../src/analysis/loop-select";
import { surpriseScore } from "../src/analysis/loop-surprise";
import type { CorrelateResult } from "../src/analysis/correlate";

describe("stats BH + fisher", () => {
  it("normalCdf(0) ≈ 0.5", () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 2);
  });

  it("fisherPValue devolve valor baixo para r forte", () => {
    const p = fisherPValue(0.9, 20);
    expect(p).toBeLessThan(0.01);
  });

  it("benjaminiHochberg devolve q ∈ [0,1]", () => {
    const ps = [0.01, 0.04, 0.03, 0.20];
    const qs = benjaminiHochberg(ps);
    expect(qs).toHaveLength(4);
    expect(qs.every((q) => q >= 0 && q <= 1)).toBe(true);
    expect(qs[0]).toBeLessThan(0.05);
  });
});

describe("loop-pvalue", () => {
  it("insuficiente → p=1", () => {
    const c: CorrelateResult = {
      verdict: "insuficiente", n: 3, nEff: 3, rLevels: null, rDiff: null,
      ciDiff: null, spearmanDiff: null, spearmanOk: false, dwLevels: null,
      adf: { x: false, y: false }, avisos: [],
    };
    expect(pValueFromCorrelate(c)).toBe(1);
  });
});

describe("loop-select", () => {
  it("canonicalPairId é simétrico", () => {
    expect(canonicalPairId("a", "b")).toBe(canonicalPairId("b", "a"));
  });

  it("selectLoopPairs devolve seeds das lentes (DB)", async () => {
    const pairs = await selectLoopPairs(50);
    expect(pairs.length).toBeGreaterThan(0);
    expect(pairs.some((p) => p.x.startsWith("contracts:") || p.y.startsWith("contracts:"))).toBe(true);
  });
});

describe("loop-surprise", () => {
  it("domínios distintos aumentam score", () => {
    const same = surpriseScore("INE", "INE", 0.5, 0.05);
    const diff = surpriseScore("INE", "Eurostat", 0.5, 0.05);
    expect(diff).toBeGreaterThan(same);
  });
});
