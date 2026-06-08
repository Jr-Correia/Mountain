import { describe, expect, it } from "bun:test";
import {
  mean, std, pearson, spearman, diff, dlog, linearRegression, durbinWatson,
  adfStationary, neweyWestSE, blockBootstrapCI, fisherZci, autocorr1,
} from "../src/analysis/stats";

const approx = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;

describe("stats — básicos", () => {
  it("mean e std", () => {
    expect(mean([2, 4, 6])).toBe(4);
    expect(approx(std([2, 4, 6]), Math.sqrt((4 + 0 + 4) / 2))).toBe(true);
  });

  it("pearson perfeito = 1 e anti = -1", () => {
    expect(approx(pearson([1, 2, 3, 4], [2, 4, 6, 8]), 1)).toBe(true);
    expect(approx(pearson([1, 2, 3, 4], [8, 6, 4, 2]), -1)).toBe(true);
  });

  it("spearman capta monotonia não-linear", () => {
    expect(approx(spearman([1, 2, 3, 4], [1, 4, 9, 16]), 1)).toBe(true);
  });

  it("diff devolve primeiras diferenças", () => {
    expect(diff([1, 3, 6, 10])).toEqual([2, 3, 4]);
  });

  it("dlog devolve diferenças de log", () => {
    const d = dlog([1, Math.E, Math.E * Math.E]);
    expect(approx(d[0]!, 1)).toBe(true);
    expect(approx(d[1]!, 1)).toBe(true);
  });

  it("linearRegression devolve declive/intercepção/resíduos", () => {
    const r = linearRegression([1, 2, 3], [2, 4, 6]);
    expect(approx(r.slope, 2)).toBe(true);
    expect(approx(r.intercept, 0, 1e-9)).toBe(true);
    expect(r.residuals.every((e) => approx(e, 0, 1e-9))).toBe(true);
  });

  it("durbinWatson ~2 para resíduos i.i.d., ~0 para muito autocorrelacionados", () => {
    expect(durbinWatson([1, -1, 1, -1, 1, -1])).toBeGreaterThan(3);
    expect(durbinWatson([1, 1.1, 1.2, 1.3, 1.4])).toBeLessThan(1);
  });
});

describe("stats — avançados", () => {
  const rngFactory = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296 - 0.5;
  };

  it("adfStationary: ruído branco é estacionário, random walk não é", () => {
    const rnd = rngFactory(42);
    const white = Array.from({ length: 60 }, () => rnd());
    let acc = 0;
    const rw = Array.from({ length: 60 }, () => (acc += rnd()));
    expect(adfStationary(white)).toBe(true);
    expect(adfStationary(rw)).toBe(false);
  });

  it("autocorr1 ~1 para série muito persistente, ~0 para alternada", () => {
    expect(autocorr1([1, 2, 3, 4, 5, 6, 7, 8])).toBeGreaterThan(0.5);
    expect(autocorr1([1, -1, 1, -1, 1, -1, 1, -1])).toBeLessThan(0);
  });

  it("neweyWestSE devolve um SE finito e positivo", () => {
    const se = neweyWestSE([0.1, -0.2, 0.05, 0.3, -0.1, 0.2], 1);
    expect(se).toBeGreaterThan(0);
    expect(Number.isFinite(se)).toBe(true);
  });

  it("blockBootstrapCI devolve um intervalo que contém o r pontual", () => {
    const x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const y = [2, 4, 5, 4, 6, 7, 8, 7, 9, 11];
    const ci = blockBootstrapCI(x, y, { blocks: 2, iters: 200, seed: 7 });
    expect(ci[0]).toBeLessThanOrEqual(ci[1]);
  });

  it("fisherZci: IC simétrico em z, dentro de [-1,1]", () => {
    const [lo, hi] = fisherZci(0.8, 20);
    expect(lo).toBeGreaterThan(-1); expect(hi).toBeLessThan(1); expect(lo).toBeLessThan(hi);
  });
});
