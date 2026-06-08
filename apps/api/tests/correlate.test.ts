import { describe, expect, it } from "bun:test";
import { correlate, type CorrelateInput } from "../src/analysis/correlate";

const lcg = (seed: number) => { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 - 0.5; }; };
const serie = (id: string, vals: number[], startYear = 2000): CorrelateInput =>
  ({ id, label: id, points: vals.map((v, i) => ({ year: startYear + i, value: v })) });

describe("correlate", () => {
  it("ESPÚRIO: dois random walks independentes com tendência → veredito 'espuria'", () => {
    const r1 = lcg(1), r2 = lcg(999);
    let a = 0, b = 0;
    const xs: number[] = [], ys: number[] = [];
    for (let i = 0; i < 30; i++) { a += r1() + 0.5; b += r2() + 0.5; xs.push(a); ys.push(b); }
    const res = correlate(serie("x", xs), serie("y", ys));
    expect(res.verdict).toBe("espuria");
    expect(Math.abs(res.rLevels!)).toBeGreaterThan(0.7);
    expect(res.avisos.some((a) => /esp[úu]ria|tend[êe]ncia|Granger/i.test(a))).toBe(true);
  });

  it("GENUÍNO: y = x + ruído pequeno em diferenças → 'valido'", () => {
    const r = lcg(7);
    const xs: number[] = [], ys: number[] = [];
    let a = 10;
    for (let i = 0; i < 25; i++) { a += r() * 2; xs.push(a); ys.push(a * 1.5 + r() * 0.1); }
    const res = correlate(serie("x", xs), serie("y", ys));
    expect(res.verdict).toBe("valido");
    expect(res.spearmanOk).toBe(true);
    expect(res.ciDiff![0] * res.ciDiff![1]).toBeGreaterThan(0);
  });

  it("INSUFICIENTE: menos de 8 anos sobrepostos → 'insuficiente'", () => {
    const res = correlate(serie("x", [1, 2, 3, 4, 5]), serie("y", [2, 3, 4, 5, 6]));
    expect(res.verdict).toBe("insuficiente");
    expect(res.n).toBe(5);
  });

  it("alinha por ano: usa só a interseção de anos", () => {
    const x = serie("x", [1, 2, 3, 4, 5, 6, 7, 8, 9], 2000);
    const y = serie("y", [1, 2, 3, 4, 5, 6, 7, 8, 9], 2004);
    const res = correlate(x, y);
    expect(res.n).toBe(5);
  });

  it("variância nula → 'insuficiente' com aviso", () => {
    const res = correlate(serie("x", [5, 5, 5, 5, 5, 5, 5, 5, 5]), serie("y", [1, 2, 3, 4, 5, 6, 7, 8, 9]));
    expect(res.verdict).toBe("insuficiente");
  });
});
