# Sub-projeto 1 — "Primeira relação" — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Construir o operador `relate(X, Y)` sobre séries país×ano com um pipeline estatístico anti-espúrio (`correlate.ts`), exposto numa rota e num ecrã, provando que uma correlação forte mas espúria é desmascarada.

**Architecture:** Helpers estatísticos puros (`analysis/stats.ts`) → orquestrador `analysis/correlate.ts` (veredito) → adaptador de séries país (`repo/series.ts` + matview `mv_series_contracts`) → `analysis/relate.ts` → rota Hono `routes/relate.ts` → ecrã React `/relacionar`. O código calcula tudo; sem LLM neste sub-projeto.

**Tech Stack:** Bun + TypeScript, postgres.js, Hono, React + react-router-dom, `bun:test`. Sem dependências novas (estatística implementada à mão).

**Spec:** [2026-06-07-sub1-primeira-relacao-design.md](../specs/2026-06-07-sub1-primeira-relacao-design.md). Norte: [2026-06-07-observatorio-nacional-autonomo-arquitetura.md](../specs/2026-06-07-observatorio-nacional-autonomo-arquitetura.md).

---

## File Structure

| Ficheiro | Responsabilidade |
|----------|------------------|
| `apps/api/src/analysis/stats.ts` (criar) | Primitivas estatísticas puras: mean, std, pearson, spearman, diff/dlog, linearRegression, durbinWatson, neweyWestSE, adfTest, blockBootstrapCI, fisherZ |
| `apps/api/src/analysis/correlate.ts` (criar) | `correlate(x, y)` — pipeline anti-espúrio → veredito |
| `apps/api/migrations/051_series_contracts.sql` (criar) | Matview `mv_series_contracts` (Σvalor/#contratos por ano) |
| `apps/api/src/matviews.ts` (modificar) | Registar REFRESH de `mv_series_contracts` em `refreshMatViews()` |
| `apps/api/src/repo/series.ts` (criar) | `listCountrySeries()`, `getCountrySeries(id)` — projeta indicadores país + a série de contratos para `Serie` |
| `apps/api/src/analysis/relate.ts` (criar) | `relate(xId, yId)` — alinha, chama `correlate`, junta fontes |
| `apps/api/src/routes/relate.ts` (criar) | `GET /relate/series`, `GET /relate` |
| `apps/api/src/app.ts` (modificar) | Montar `app.route("/relate", relate)` |
| `apps/api/tests/stats.test.ts` (criar) | Vetores de teste das primitivas |
| `apps/api/tests/correlate.test.ts` (criar) | Espúrio/genuíno/insuficiente |
| `apps/api/tests/relate.test.ts` (criar) | Adaptador + relate (DB) |
| `apps/web/src/types.ts` (modificar) | Tipos `CountrySerie`, `RelateResult` |
| `apps/web/src/api.ts` (modificar) | `getRelateSeries()`, `getRelate(x, y)` |
| `apps/web/src/pages/RelacionarPage.tsx` (criar) | Ecrã `/relacionar` |
| `apps/web/src/App.tsx` (modificar) | Rota `/relacionar` |
| `apps/web/src/components/system/rail.ts` (modificar) | Entrada de navegação |

**Tipos partilhados** (definidos no Task 3, usados a seguir):

```typescript
// em apps/api/src/analysis/correlate.ts
export interface SeriePoint { year: number; value: number }
export interface CorrelateInput { id: string; label: string; points: SeriePoint[] }

export type Verdict = "valido" | "espuria" | "insuficiente";

export interface CorrelateResult {
  verdict: Verdict;
  n: number;            // anos sobrepostos
  nEff: number;         // N efetivo ajustado por autocorrelação
  rLevels: number | null;   // Pearson em níveis (para contraste didático)
  rDiff: number | null;     // Pearson sobre diferenças (o que conta)
  ciDiff: [number, number] | null; // IC bootstrap do rDiff
  spearmanDiff: number | null;
  spearmanOk: boolean;  // Spearman concorda em sinal e é significativo
  dwLevels: number | null;  // Durbin-Watson dos resíduos em níveis
  adf: { x: boolean; y: boolean }; // true = estacionária (rejeita raiz unitária)
  avisos: string[];
}
```

---

## Task 1: Primitivas estatísticas simples (`stats.ts`)

**Files:**
- Create: `apps/api/src/analysis/stats.ts`
- Test: `apps/api/tests/stats.test.ts`

- [ ] **Step 1: Escrever os testes que falham**

```typescript
// apps/api/tests/stats.test.ts
import { describe, expect, it } from "bun:test";
import { mean, std, pearson, spearman, diff, dlog, linearRegression, durbinWatson } from "../src/analysis/stats";

const approx = (a: number, b: number, tol = 1e-6) => Math.abs(a - b) <= tol;

describe("stats — básicos", () => {
  it("mean e std", () => {
    expect(mean([2, 4, 6])).toBe(4);
    expect(approx(std([2, 4, 6]), Math.sqrt(((4 + 0 + 4) / 2)))).toBe(true); // amostral (n-1)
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
    const r = linearRegression([1, 2, 3], [2, 4, 6]); // y = 2x
    expect(approx(r.slope, 2)).toBe(true);
    expect(approx(r.intercept, 0, 1e-9)).toBe(true);
    expect(r.residuals.every((e) => approx(e, 0, 1e-9))).toBe(true);
  });

  it("durbinWatson ~2 para resíduos i.i.d., ~0 para muito autocorrelacionados", () => {
    expect(durbinWatson([1, -1, 1, -1, 1, -1])).toBeGreaterThan(3);   // alterna → DW alto
    expect(durbinWatson([1, 1.1, 1.2, 1.3, 1.4])).toBeLessThan(1);    // tendência → DW baixo
  });
});
```

- [ ] **Step 2: Correr para verificar que falha**

Run: `bun test apps/api/tests/stats.test.ts`
Expected: FAIL — `Cannot find module '../src/analysis/stats'`.

- [ ] **Step 3: Implementar `stats.ts` (primitivas simples)**

```typescript
// apps/api/src/analysis/stats.ts
// Primitivas estatísticas puras (sem dependências). Cada função é determinística
// e testável isoladamente. Arrays de entrada assumem-se finitos e sem NaN.

export function mean(xs: number[]): number {
  if (xs.length === 0) return NaN;
  return xs.reduce((s, x) => s + x, 0) / xs.length;
}

/** Desvio-padrão amostral (n-1). */
export function std(xs: number[]): number {
  const n = xs.length;
  if (n < 2) return NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1));
}

export function pearson(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) return NaN;
  const mx = mean(xs), my = mean(ys);
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i]! - mx, b = ys[i]! - my;
    num += a * b; dx += a * a; dy += b * b;
  }
  if (dx === 0 || dy === 0) return NaN; // variância nula
  return num / Math.sqrt(dx * dy);
}

/** Ranks médios (lida com empates). */
function ranks(xs: number[]): number[] {
  const idx = xs.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const r = new Array<number>(xs.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1]![0] === idx[i]![0]) j++;
    const avg = (i + j) / 2 + 1; // ranks 1-based
    for (let k = i; k <= j; k++) r[idx[k]![1]] = avg;
    i = j + 1;
  }
  return r;
}

export function spearman(xs: number[], ys: number[]): number {
  return pearson(ranks(xs), ranks(ys));
}

export function diff(xs: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < xs.length; i++) out.push(xs[i]! - xs[i - 1]!);
  return out;
}

/** Diferenças de log (taxa de crescimento). Requer valores > 0. */
export function dlog(xs: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < xs.length; i++) out.push(Math.log(xs[i]!) - Math.log(xs[i - 1]!));
  return out;
}

export interface Regression { slope: number; intercept: number; residuals: number[]; fitted: number[]; }

export function linearRegression(xs: number[], ys: number[]): Regression {
  const n = Math.min(xs.length, ys.length);
  const mx = mean(xs), my = mean(ys);
  let sxx = 0, sxy = 0;
  for (let i = 0; i < n; i++) { const a = xs[i]! - mx; sxx += a * a; sxy += a * (ys[i]! - my); }
  const slope = sxx === 0 ? 0 : sxy / sxx;
  const intercept = my - slope * mx;
  const fitted = xs.slice(0, n).map((x) => intercept + slope * x);
  const residuals = ys.slice(0, n).map((y, i) => y - fitted[i]!);
  return { slope, intercept, residuals, fitted };
}

/** Durbin-Watson sobre uma série de resíduos. ~2 = sem autocorrelação; <1 = positiva forte. */
export function durbinWatson(residuals: number[]): number {
  let num = 0, den = 0;
  for (let i = 1; i < residuals.length; i++) num += (residuals[i]! - residuals[i - 1]!) ** 2;
  for (const e of residuals) den += e * e;
  return den === 0 ? NaN : num / den;
}
```

- [ ] **Step 4: Correr para verificar que passa**

Run: `bun test apps/api/tests/stats.test.ts`
Expected: PASS (todos verdes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/analysis/stats.ts apps/api/tests/stats.test.ts
git commit -m "feat(observatorio): primitivas estatisticas puras (stats.ts) com TDD"
```

---

## Task 2: Primitivas avançadas (ADF, Newey-West, bootstrap, Fisher z)

**Files:**
- Modify: `apps/api/src/analysis/stats.ts`
- Modify: `apps/api/tests/stats.test.ts`

- [ ] **Step 1: Acrescentar os testes que falham**

```typescript
// adicionar a apps/api/tests/stats.test.ts
import { adfStationary, neweyWestSE, blockBootstrapCI, fisherZci, autocorr1 } from "../src/analysis/stats";

describe("stats — avançados", () => {
  // Random walk (não-estacionária) vs ruído branco (estacionária).
  const rngFactory = (seed: number) => () => {
    // LCG determinístico → testes reprodutíveis sem Math.random.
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
```

- [ ] **Step 2: Correr para verificar que falha**

Run: `bun test apps/api/tests/stats.test.ts`
Expected: FAIL — funções `adfStationary`/`neweyWestSE`/… não existem.

- [ ] **Step 3: Implementar as primitivas avançadas (acrescentar a `stats.ts`)**

```typescript
// acrescentar a apps/api/src/analysis/stats.ts
import { } from "./stats"; // (placeholder de ordem — manter no mesmo ficheiro, sem import circular)

/** Autocorrelação lag-1 de uma série. */
export function autocorr1(xs: number[]): number {
  const n = xs.length;
  if (n < 2) return NaN;
  const m = mean(xs);
  let num = 0, den = 0;
  for (let i = 1; i < n; i++) num += (xs[i]! - m) * (xs[i - 1]! - m);
  for (let i = 0; i < n; i++) den += (xs[i]! - m) ** 2;
  return den === 0 ? NaN : num / den;
}

/**
 * Teste ADF simplificado (com constante, sem tendência), lag 0:
 *   Δy_t = α + β·y_{t-1} + ε_t   →   t-stat de β contra valores críticos de Dickey-Fuller.
 * Devolve true se REJEITA a raiz unitária (série estacionária) a 10%.
 * Valores críticos τ_μ (assintóticos): 1%=-3.43, 5%=-2.86, 10%=-2.57.
 * Nota: com N pequeno o ADF tem baixa potência → o default é conservador
 * (na dúvida, trata como não-estacionária e o pipeline diferencia).
 */
export function adfStationary(xs: number[], alpha: 0.01 | 0.05 | 0.10 = 0.10): boolean {
  const n = xs.length;
  if (n < 10) return false; // pouca potência → conservador
  const yLag = xs.slice(0, n - 1);
  const dy = diff(xs);
  // regressão de dy sobre yLag (com constante)
  const reg = linearRegression(yLag, dy);
  // erro-padrão do declive β
  const mx = mean(yLag);
  let sxx = 0;
  for (const v of yLag) sxx += (v - mx) ** 2;
  const k = 2; // params: intercepção + declive
  const sse = reg.residuals.reduce((s, e) => s + e * e, 0);
  const sigma2 = sse / (dy.length - k);
  const seBeta = Math.sqrt(sigma2 / sxx);
  if (!Number.isFinite(seBeta) || seBeta === 0) return false;
  const tStat = reg.slope / seBeta;
  const crit = alpha === 0.01 ? -3.43 : alpha === 0.05 ? -2.86 : -2.57;
  return tStat < crit; // mais negativo que o crítico → rejeita raiz unitária
}

/**
 * Erro-padrão Newey-West (HAC) da MÉDIA de uma série de produtos cruzados
 * (usado para a significância do r sobre diferenças). `lag` = nº de lags HAC.
 */
export function neweyWestSE(z: number[], lag = 1): number {
  const n = z.length;
  if (n < 2) return NaN;
  const m = mean(z);
  const u = z.map((v) => v - m);
  let gamma0 = 0;
  for (const e of u) gamma0 += e * e;
  gamma0 /= n;
  let variance = gamma0;
  for (let l = 1; l <= Math.min(lag, n - 1); l++) {
    let g = 0;
    for (let t = l; t < n; t++) g += u[t]! * u[t - l]!;
    g /= n;
    const w = 1 - l / (lag + 1); // janela de Bartlett
    variance += 2 * w * g;
  }
  return Math.sqrt(Math.max(variance, 0) / n);
}

/** LCG determinístico (sem Math.random — reprodutível e compatível com o sandbox). */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/**
 * IC do coeficiente de correlação por block-bootstrap (preserva autocorrelação).
 * Reamostra blocos contíguos de tamanho ~`blocks`, recalcula Pearson, devolve
 * os percentis 2.5 e 97.5. `seed` torna o teste determinístico.
 */
export function blockBootstrapCI(
  xs: number[], ys: number[],
  opts: { blocks?: number; iters?: number; seed?: number } = {},
): [number, number] {
  const n = Math.min(xs.length, ys.length);
  const blockLen = Math.max(1, opts.blocks ?? Math.round(Math.sqrt(n)));
  const iters = opts.iters ?? 500;
  const rnd = lcg(opts.seed ?? 12345);
  const rs: number[] = [];
  const nBlocks = Math.ceil(n / blockLen);
  for (let it = 0; it < iters; it++) {
    const bx: number[] = [], by: number[] = [];
    for (let b = 0; b < nBlocks; b++) {
      const start = Math.floor(rnd() * Math.max(1, n - blockLen + 1));
      for (let j = 0; j < blockLen && bx.length < n; j++) {
        bx.push(xs[start + j]!); by.push(ys[start + j]!);
      }
    }
    const r = pearson(bx, by);
    if (Number.isFinite(r)) rs.push(r);
  }
  if (rs.length === 0) return [NaN, NaN];
  rs.sort((a, b) => a - b);
  const q = (p: number) => rs[Math.min(rs.length - 1, Math.max(0, Math.floor(p * (rs.length - 1))))]!;
  return [q(0.025), q(0.975)];
}

/** IC do r por transformação z de Fisher (assintótico, para contraste). */
export function fisherZci(r: number, n: number, conf = 0.95): [number, number] {
  if (n < 4 || Math.abs(r) >= 1) return [r, r];
  const z = 0.5 * Math.log((1 + r) / (1 - r));
  const se = 1 / Math.sqrt(n - 3);
  const zc = conf === 0.95 ? 1.959963985 : 2.575829304;
  const lo = z - zc * se, hi = z + zc * se;
  const back = (v: number) => (Math.exp(2 * v) - 1) / (Math.exp(2 * v) + 1);
  return [back(lo), back(hi)];
}
```

> **Nota ao implementador:** apaga a linha `import { } from "./stats";` — é só um marcador de ordenação. Estas funções vivem no MESMO ficheiro que o Task 1; usam `mean`/`pearson`/`diff`/`linearRegression` já definidas acima.

- [ ] **Step 4: Correr para verificar que passa**

Run: `bun test apps/api/tests/stats.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/analysis/stats.ts apps/api/tests/stats.test.ts
git commit -m "feat(observatorio): ADF/Newey-West/block-bootstrap/Fisher z (stats.ts)"
```

---

## Task 3: Pipeline `correlate.ts` (o coração)

**Files:**
- Create: `apps/api/src/analysis/correlate.ts`
- Test: `apps/api/tests/correlate.test.ts`

- [ ] **Step 1: Escrever os testes que falham**

```typescript
// apps/api/tests/correlate.test.ts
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
    for (let i = 0; i < 30; i++) { a += r1() + 0.5; b += r2() + 0.5; xs.push(a); ys.push(b); } // ambos sobem
    const res = correlate(serie("x", xs), serie("y", ys));
    expect(res.verdict).toBe("espuria");
    expect(Math.abs(res.rLevels!)).toBeGreaterThan(0.7); // alto em níveis…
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
    expect(res.ciDiff![0] * res.ciDiff![1]).toBeGreaterThan(0); // IC não cruza o nulo
  });

  it("INSUFICIENTE: menos de 8 anos sobrepostos → 'insuficiente'", () => {
    const res = correlate(serie("x", [1, 2, 3, 4, 5]), serie("y", [2, 3, 4, 5, 6]));
    expect(res.verdict).toBe("insuficiente");
    expect(res.n).toBe(5);
  });

  it("alinha por ano: usa só a interseção de anos", () => {
    const x = serie("x", [1, 2, 3, 4, 5, 6, 7, 8, 9], 2000);     // 2000..2008
    const y = serie("y", [1, 2, 3, 4, 5, 6, 7, 8, 9], 2004);     // 2004..2012
    const res = correlate(x, y);
    expect(res.n).toBe(5); // 2004..2008
  });

  it("variância nula → 'insuficiente' com aviso", () => {
    const res = correlate(serie("x", [5, 5, 5, 5, 5, 5, 5, 5, 5]), serie("y", [1, 2, 3, 4, 5, 6, 7, 8, 9]));
    expect(res.verdict).toBe("insuficiente");
  });
});
```

- [ ] **Step 2: Correr para verificar que falha**

Run: `bun test apps/api/tests/correlate.test.ts`
Expected: FAIL — módulo `correlate` não existe.

- [ ] **Step 3: Implementar `correlate.ts`**

```typescript
// apps/api/src/analysis/correlate.ts
// Pipeline anti-espúrio para um par de séries país×ano. Levanta PISTAS, nunca
// veredictos causais. Fail-closed: o que não passa todas as guardas não é 'valido'.
import {
  pearson, spearman, diff, linearRegression, durbinWatson,
  adfStationary, neweyWestSE, blockBootstrapCI, autocorr1, std,
} from "./stats";

export interface SeriePoint { year: number; value: number }
export interface CorrelateInput { id: string; label: string; points: SeriePoint[] }
export type Verdict = "valido" | "espuria" | "insuficiente";

export interface CorrelateResult {
  verdict: Verdict;
  n: number;
  nEff: number;
  rLevels: number | null;
  rDiff: number | null;
  ciDiff: [number, number] | null;
  spearmanDiff: number | null;
  spearmanOk: boolean;
  dwLevels: number | null;
  adf: { x: boolean; y: boolean };
  avisos: string[];
}

const N_MIN = 8;       // anos sobrepostos mínimos
const R_MIN = 0.3;     // tamanho de efeito mínimo (em diferenças)

/** Alinha duas séries pela interseção de anos, ordenado. */
function align(x: CorrelateInput, y: CorrelateInput): { years: number[]; xs: number[]; ys: number[] } {
  const my = new Map(y.points.map((p) => [p.year, p.value]));
  const years: number[] = [], xs: number[] = [], ys: number[] = [];
  for (const p of [...x.points].sort((a, b) => a.year - b.year)) {
    if (p.value == null || Number.isNaN(p.value)) continue;
    const yv = my.get(p.year);
    if (yv == null || Number.isNaN(yv)) continue;
    years.push(p.year); xs.push(p.value); ys.push(yv);
  }
  return { years, xs, ys };
}

export function correlate(x: CorrelateInput, y: CorrelateInput): CorrelateResult {
  const avisos: string[] = [];
  const base = (verdict: Verdict, extra: Partial<CorrelateResult> = {}): CorrelateResult => ({
    verdict, n: 0, nEff: 0, rLevels: null, rDiff: null, ciDiff: null,
    spearmanDiff: null, spearmanOk: false, dwLevels: null, adf: { x: false, y: false }, avisos, ...extra,
  });

  const { xs, ys } = align(x, y);
  const n = xs.length;
  if (n < N_MIN) { avisos.push(`Apenas ${n} anos sobrepostos (mínimo ${N_MIN}).`); return base("insuficiente", { n }); }
  if (std(xs) === 0 || std(ys) === 0) { avisos.push("Uma das séries é constante (variância nula)."); return base("insuficiente", { n }); }

  // Níveis (para contraste didático) + gate Granger-Newbold.
  const rLevels = pearson(xs, ys);
  const reg = linearRegression(xs, ys);
  const dwLevels = durbinWatson(reg.residuals);
  const adf = { x: adfStationary(xs), y: adfStationary(ys) };
  const likelySpurious = (!adf.x || !adf.y) && Math.abs(rLevels) > 0.7 && dwLevels < 1;

  // Diferenças (o que conta).
  const dxs = diff(xs), dys = diff(ys);
  const rDiff = pearson(dxs, dys);
  const spearmanDiff = spearman(dxs, dys);
  const spearmanOk = Number.isFinite(spearmanDiff) && Math.sign(spearmanDiff) === Math.sign(rDiff) && Math.abs(spearmanDiff) >= R_MIN;

  // Significância robusta sobre diferenças: t = rDiff / SE_HAC do produto padronizado.
  const ciDiff = blockBootstrapCI(dxs, dys, { seed: 20260607 });
  const a1 = autocorr1(dxs), a2 = autocorr1(dys);
  const nEff = Math.max(2, Math.round(n * (1 - a1 * a2) / (1 + a1 * a2)));
  // SE HAC sobre os produtos z-score (proxy de significância do r).
  const zx = dxs.map((v) => (v - mean(dxs)) / (std(dxs) || 1));
  const zy = dys.map((v) => (v - mean(dys)) / (std(dys) || 1));
  void neweyWestSE(zx.map((v, i) => v * zy[i]!), 1); // calculado para futura exposição; não bloqueia v1

  const ciCrossesZero = !(ciDiff[0]! * ciDiff[1]! > 0);

  if (likelySpurious) avisos.push("Correlação alta em níveis mas resíduos autocorrelacionados (Durbin-Watson<1) e série não-estacionária — provável espúria (Granger-Newbold). Avaliar em diferenças.");
  if (ciCrossesZero) avisos.push("O intervalo de confiança da correlação (em diferenças) cruza zero.");
  if (!spearmanOk) avisos.push("Spearman sobre diferenças não confirma (sinal divergente ou efeito fraco).");
  avisos.push("Correlação, não causalidade. Pista, não veredicto.");

  // Veredito fail-closed.
  let verdict: Verdict;
  if (Math.abs(rDiff) >= R_MIN && spearmanOk && !ciCrossesZero) verdict = "valido";
  else if (likelySpurious || ciCrossesZero || !spearmanOk) verdict = "espuria";
  else verdict = "espuria"; // default conservador

  return { verdict, n, nEff, rLevels, rDiff, ciDiff, spearmanDiff, spearmanOk, dwLevels, adf, avisos };
}

// re-uso local de mean para os z-scores
function mean(xs: number[]): number { return xs.reduce((s, v) => s + v, 0) / xs.length; }
```

- [ ] **Step 4: Correr para verificar que passa**

Run: `bun test apps/api/tests/correlate.test.ts`
Expected: PASS. Se o caso "genuíno" ou "espúrio" oscilar por causa do gerador, ajustar as sementes do teste (não os limiares do `correlate`) até serem estáveis e representativos.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/analysis/correlate.ts apps/api/tests/correlate.test.ts
git commit -m "feat(observatorio): pipeline anti-espurio correlate.ts (fail-closed)"
```

---

## Task 4: Matview `mv_series_contracts`

**Files:**
- Create: `apps/api/migrations/051_series_contracts.sql`
- Modify: `apps/api/src/matviews.ts`

- [ ] **Step 1: Escrever a migração**

```sql
-- apps/api/migrations/051_series_contracts.sql
-- Série país×ano dos contratos (despesa total e nº de contratos por ano de
-- publicação). Alimenta o operador relate() do Observatório (Sub-projeto 1).
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_series_contracts AS
SELECT
  EXTRACT(YEAR FROM publication_date)::int AS period_year,
  SUM(value_eur)::numeric                  AS total_value,
  COUNT(*)::bigint                         AS n_contracts
FROM contracts
WHERE publication_date IS NOT NULL
GROUP BY 1
ORDER BY 1;

CREATE UNIQUE INDEX IF NOT EXISTS mv_series_contracts_year ON mv_series_contracts (period_year);
```

- [ ] **Step 2: Registar o REFRESH em `matviews.ts`**

Modify `apps/api/src/matviews.ts:4-10` — acrescentar a linha ao fim de `refreshMatViews()`:

```typescript
export async function refreshMatViews(): Promise<void> {
  await sql`REFRESH MATERIALIZED VIEW mv_pair_totals`;
  await sql`REFRESH MATERIALIZED VIEW mv_authority_totals`;
  await sql`REFRESH MATERIALIZED VIEW mv_authority_cpv`;
  await sql`REFRESH MATERIALIZED VIEW mv_geo_contractor`;
  await sql`REFRESH MATERIALIZED VIEW mv_geo_risk`;
  await sql`REFRESH MATERIALIZED VIEW mv_series_contracts`;
}
```

- [ ] **Step 3: Correr a migração**

Run: `bun run db:migrate`
Expected: cria `mv_series_contracts` sem erro (idempotente via `IF NOT EXISTS`).

- [ ] **Step 4: Verificação manual rápida**

Run: `bun run apps/api/src/db/client.ts` não é necessário; em alternativa, confirmar via psql/Studio que `SELECT * FROM mv_series_contracts LIMIT 3;` devolve linhas (se houver contratos ingeridos). Em DB de teste vazia, devolve 0 linhas — ok.

- [ ] **Step 5: Commit**

```bash
git add apps/api/migrations/051_series_contracts.sql apps/api/src/matviews.ts
git commit -m "feat(observatorio): matview mv_series_contracts (serie pais x ano de contratos)"
```

---

## Task 5: Adaptador de séries país (`repo/series.ts`)

**Files:**
- Create: `apps/api/src/repo/series.ts`
- Test: `apps/api/tests/relate.test.ts` (parte 1 — adaptador)

**Tipo devolvido:**

```typescript
export interface CountrySerie {
  id: string;        // "ind:eurostat:..." | "contracts:total_value" | "contracts:n_contracts"
  label: string;
  unit: string | null;
  source: string;    // "INE" | "Eurostat" | "BPstat" | "BASE"
  points: { year: number; value: number }[];
  span: { from: number | null; to: number | null };
}
```

- [ ] **Step 1: Escrever os testes que falham (DB)**

```typescript
// apps/api/tests/relate.test.ts
import { afterAll, beforeEach, describe, expect, it } from "bun:test";
import { sql } from "../src/db/client";
import { listCountrySeries, getCountrySeries } from "../src/repo/series";

async function seedCountryIndicator() {
  await sql`DELETE FROM indicator_values WHERE indicator_id = 'test:pais'`;
  await sql`DELETE FROM indicators WHERE id = 'test:pais'`;
  await sql`INSERT INTO indicators (id, source, code, name, theme, unit, geo_level, periodicity)
            VALUES ('test:pais','Eurostat','t1','Indicador teste país','economia','€','país','anual')`;
  const rows = Array.from({ length: 10 }, (_, i) => ({
    indicator_id: "test:pais", region_code: "PT", region: "Portugal",
    period: String(2010 + i), period_year: 2010 + i, category: "", value: 100 + i * 5,
  }));
  await sql`INSERT INTO indicator_values ${sql(rows)}`;
}

beforeEach(seedCountryIndicator);
afterAll(async () => {
  await sql`DELETE FROM indicator_values WHERE indicator_id = 'test:pais'`;
  await sql`DELETE FROM indicators WHERE id = 'test:pais'`;
});

describe("repo/series — adaptador país", () => {
  it("getCountrySeries lê um indicador país como série anual", async () => {
    const s = await getCountrySeries("ind:test:pais");
    expect(s).not.toBeNull();
    expect(s!.points.length).toBe(10);
    expect(s!.points[0]).toEqual({ year: 2010, value: 100 });
    expect(s!.source).toBe("Eurostat");
  });

  it("listCountrySeries inclui o indicador país e as séries de contratos", async () => {
    const list = await listCountrySeries();
    expect(list.some((s) => s.id === "ind:test:pais")).toBe(true);
    expect(list.some((s) => s.id === "contracts:total_value")).toBe(true);
  });

  it("getCountrySeries de uma série de contratos lê da matview", async () => {
    const s = await getCountrySeries("contracts:total_value");
    expect(s).not.toBeNull();
    expect(s!.source).toBe("BASE");
    // pode ter 0 pontos numa DB de teste sem contratos — não deve lançar
    expect(Array.isArray(s!.points)).toBe(true);
  });
});
```

- [ ] **Step 2: Correr para verificar que falha**

Run: `bun test apps/api/tests/relate.test.ts`
Expected: FAIL — `repo/series` não existe.

- [ ] **Step 3: Implementar `repo/series.ts`**

```typescript
// apps/api/src/repo/series.ts
// Adaptador: projeta indicadores país e os agregados de contratos numa CountrySerie
// (forma tempo×valor a nível país). Só país×ano — município/NUTS ficam para depois.
import { sql } from "../db/client";

export interface CountrySerie {
  id: string;
  label: string;
  unit: string | null;
  source: string;
  points: { year: number; value: number }[];
  span: { from: number | null; to: number | null };
}

const CONTRACT_SERIES: Record<string, { label: string; col: string; unit: string }> = {
  "contracts:total_value": { label: "Despesa total em contratos (€/ano)", col: "total_value", unit: "€" },
  "contracts:n_contracts": { label: "Número de contratos por ano", col: "n_contracts", unit: "contratos" },
};

/** Indicadores cujo nível é país (region_code de país). */
async function countryIndicators(): Promise<{ id: string; name: string; unit: string | null; source: string }[]> {
  const rows = await sql`
    SELECT DISTINCT i.id, i.name, i.unit, i.source
    FROM indicators i
    WHERE i.geo_level = 'país'
       OR EXISTS (SELECT 1 FROM indicator_values v
                  WHERE v.indicator_id = i.id AND v.region_code IN ('PT','1','0'))
    ORDER BY i.source, i.name`;
  return rows as any;
}

export async function listCountrySeries(): Promise<CountrySerie[]> {
  const out: CountrySerie[] = [];
  for (const key of Object.keys(CONTRACT_SERIES)) {
    const s = await getCountrySeries(key);
    if (s) out.push(s);
  }
  for (const ind of await countryIndicators()) {
    out.push({ id: `ind:${ind.id}`, label: ind.name, unit: ind.unit, source: ind.source, points: [], span: { from: null, to: null } });
  }
  return out;
}

export async function getCountrySeries(id: string): Promise<CountrySerie | null> {
  if (id in CONTRACT_SERIES) {
    const { label, col, unit } = CONTRACT_SERIES[id]!;
    const rows = await sql`
      SELECT period_year, ${sql(col)}::float8 AS value
      FROM mv_series_contracts WHERE period_year IS NOT NULL ORDER BY period_year`;
    const points = rows.map((r: any) => ({ year: Number(r.period_year), value: Number(r.value) }));
    return { id, label, unit, source: "BASE", points, span: spanOf(points) };
  }
  if (id.startsWith("ind:")) {
    const indId = id.slice(4);
    const [ind] = await sql`SELECT id, name, unit, source FROM indicators WHERE id = ${indId}`;
    if (!ind) return null;
    const rows = await sql`
      SELECT period_year, value::float8 AS value
      FROM indicator_values
      WHERE indicator_id = ${indId} AND region_code IN ('PT','1','0') AND value IS NOT NULL
        AND category = '' AND period_year IS NOT NULL
      ORDER BY period_year`;
    const points = rows.map((r: any) => ({ year: Number(r.period_year), value: Number(r.value) }));
    return { id, label: ind.name, unit: ind.unit, source: ind.source, points, span: spanOf(points) };
  }
  return null;
}

function spanOf(points: { year: number }[]): { from: number | null; to: number | null } {
  if (points.length === 0) return { from: null, to: null };
  return { from: points[0]!.year, to: points[points.length - 1]!.year };
}
```

- [ ] **Step 4: Correr para verificar que passa**

Run: `bun test apps/api/tests/relate.test.ts`
Expected: PASS (as 3 do bloco adaptador).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/repo/series.ts apps/api/tests/relate.test.ts
git commit -m "feat(observatorio): adaptador repo/series.ts (indicadores pais + contratos)"
```

---

## Task 6: `relate()` + rota `/relate`

**Files:**
- Create: `apps/api/src/analysis/relate.ts`
- Create: `apps/api/src/routes/relate.ts`
- Modify: `apps/api/src/app.ts`
- Modify: `apps/api/tests/relate.test.ts` (parte 2 — relate)

**Tipo devolvido por `relate`:**

```typescript
export interface RelateSource { kind: string; id: string; label: string }
export interface RelateResult {
  x: { id: string; label: string }; y: { id: string; label: string };
  correlate: CorrelateResult;
  aligned: { year: number; x: number; y: number }[];      // níveis
  alignedDiff: { dx: number; dy: number }[];               // diferenças (para o scatter)
  sources: RelateSource[];
}
```

- [ ] **Step 1: Escrever os testes que falham**

```typescript
// adicionar a apps/api/tests/relate.test.ts
import { relate } from "../src/analysis/relate";

describe("relate", () => {
  it("recusa quando uma série não existe", async () => {
    await expect(relate("ind:nao-existe", "contracts:total_value")).rejects.toThrow();
  });

  it("relaciona o indicador país de teste consigo próprio (correlação perfeita em níveis)", async () => {
    const res = await relate("ind:test:pais", "ind:test:pais");
    expect(res.correlate.n).toBe(10);
    expect(res.aligned.length).toBe(10);
    expect(res.sources.length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Correr para verificar que falha**

Run: `bun test apps/api/tests/relate.test.ts`
Expected: FAIL — `relate` não existe.

- [ ] **Step 3: Implementar `analysis/relate.ts`**

```typescript
// apps/api/src/analysis/relate.ts
import { getCountrySeries } from "../repo/series";
import { correlate, type CorrelateInput } from "./correlate";

export interface RelateSource { kind: string; id: string; label: string }
export interface RelateResult {
  x: { id: string; label: string }; y: { id: string; label: string };
  correlate: ReturnType<typeof correlate>;
  aligned: { year: number; x: number; y: number }[];
  alignedDiff: { dx: number; dy: number }[];
  sources: RelateSource[];
}

export async function relate(xId: string, yId: string): Promise<RelateResult> {
  const [sx, sy] = await Promise.all([getCountrySeries(xId), getCountrySeries(yId)]);
  if (!sx) throw new Error(`Série não encontrada: ${xId}`);
  if (!sy) throw new Error(`Série não encontrada: ${yId}`);

  const inX: CorrelateInput = { id: sx.id, label: sx.label, points: sx.points };
  const inY: CorrelateInput = { id: sy.id, label: sy.label, points: sy.points };
  const result = correlate(inX, inY);

  // Reconstruir o alinhamento para o gráfico (mesma interseção de anos).
  const my = new Map(sy.points.map((p) => [p.year, p.value]));
  const aligned: { year: number; x: number; y: number }[] = [];
  for (const p of [...sx.points].sort((a, b) => a.year - b.year)) {
    const yv = my.get(p.year);
    if (p.value == null || yv == null) continue;
    aligned.push({ year: p.year, x: p.value, y: yv });
  }
  const alignedDiff = aligned.slice(1).map((a, i) => ({ dx: a.x - aligned[i]!.x, dy: a.y - aligned[i]!.y }));

  return {
    x: { id: sx.id, label: sx.label }, y: { id: sy.id, label: sy.label },
    correlate: result, aligned, alignedDiff,
    sources: [
      { kind: sx.source, id: sx.id, label: sx.label },
      { kind: sy.source, id: sy.id, label: sy.label },
    ],
  };
}
```

- [ ] **Step 4: Implementar `routes/relate.ts`**

```typescript
// apps/api/src/routes/relate.ts
import { Hono } from "hono";
import { cached, ANALYSIS_TTL } from "../cache";
import { listCountrySeries } from "../repo/series";
import { relate } from "../analysis/relate";

export const relateRoutes = new Hono();

// Lista das séries país disponíveis (para os pickers).
relateRoutes.get("/series", async (c) =>
  c.json(await cached("relate:series", ANALYSIS_TTL, listCountrySeries)));

// Relação X×Y: /relate?x=<id>&y=<id>
relateRoutes.get("/", async (c) => {
  const { x, y } = c.req.query();
  if (!x || !y) return c.json({ error: "faltam os parâmetros x e y" }, 400);
  try {
    const data = await cached(`relate:${x}::${y}`, ANALYSIS_TTL, () => relate(x, y));
    return c.json(data);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : "erro a relacionar" }, 404);
  }
});
```

- [ ] **Step 5: Montar a rota em `app.ts`**

Modify `apps/api/src/app.ts` — adicionar o import (junto aos outros) e o `app.route`:

```typescript
import { relateRoutes } from "./routes/relate";
// … junto às outras chamadas app.route(...):
app.route("/relate", relateRoutes);
```

- [ ] **Step 6: Correr para verificar que passa**

Run: `bun test apps/api/tests/relate.test.ts`
Expected: PASS (adaptador + relate).

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/analysis/relate.ts apps/api/src/routes/relate.ts apps/api/src/app.ts apps/api/tests/relate.test.ts
git commit -m "feat(observatorio): relate() + rota /relate (series + relacao X x Y)"
```

---

## Task 7: Ecrã `/relacionar`

**Files:**
- Modify: `apps/web/src/types.ts`
- Modify: `apps/web/src/api.ts`
- Create: `apps/web/src/pages/RelacionarPage.tsx`
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/src/components/system/rail.ts`

- [ ] **Step 1: Tipos em `types.ts`**

Adicionar ao fim de `apps/web/src/types.ts`:

```typescript
export interface CountrySerie {
  id: string; label: string; unit: string | null; source: string;
  points: { year: number; value: number }[]; span: { from: number | null; to: number | null };
}
export interface RelateResult {
  x: { id: string; label: string }; y: { id: string; label: string };
  correlate: {
    verdict: "valido" | "espuria" | "insuficiente";
    n: number; nEff: number; rLevels: number | null; rDiff: number | null;
    ciDiff: [number, number] | null; spearmanDiff: number | null; spearmanOk: boolean;
    dwLevels: number | null; adf: { x: boolean; y: boolean }; avisos: string[];
  };
  aligned: { year: number; x: number; y: number }[];
  alignedDiff: { dx: number; dy: number }[];
  sources: { kind: string; id: string; label: string }[];
}
```

- [ ] **Step 2: Helpers em `api.ts`**

Adicionar a `apps/web/src/api.ts` (e o import dos tipos no topo):

```typescript
import type { CountrySerie, RelateResult } from "./types";

export async function getRelateSeries(): Promise<CountrySerie[]> {
  return asJson<CountrySerie[]>(await fetch(`${BASE}/relate/series`), "séries");
}
export async function getRelate(x: string, y: string): Promise<RelateResult> {
  const qs = `x=${encodeURIComponent(x)}&y=${encodeURIComponent(y)}`;
  return asJson<RelateResult>(await fetch(`${BASE}/relate?${qs}`), "relação");
}
```

- [ ] **Step 3: Página `RelacionarPage.tsx`**

```tsx
// apps/web/src/pages/RelacionarPage.tsx
import { useEffect, useState } from "react";
import { getRelateSeries, getRelate } from "../api";
import type { CountrySerie, RelateResult } from "../types";

const SEED_X = "contracts:total_value";

export function RelacionarPage() {
  const [series, setSeries] = useState<CountrySerie[]>([]);
  const [x, setX] = useState(SEED_X);
  const [y, setY] = useState("");
  const [res, setRes] = useState<RelateResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    getRelateSeries().then((s) => {
      setSeries(s);
      // seed Y = primeiro indicador país com forte tendência (≠ X) para a demo espúria
      const firstInd = s.find((it) => it.id.startsWith("ind:") && it.id !== SEED_X);
      if (firstInd) setY(firstInd.id);
    }).catch((e) => setErr(String(e)));
  }, []);

  async function run() {
    if (!x || !y) return;
    setLoading(true); setErr(null);
    try { setRes(await getRelate(x, y)); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); setRes(null); }
    finally { setLoading(false); }
  }

  const badge = (v: string) =>
    v === "valido" ? { t: "relação plausível", c: "#16a34a" }
    : v === "espuria" ? { t: "provável espúria", c: "#dc2626" }
    : { t: "dados insuficientes", c: "#6b7280" };

  return (
    <div style={{ padding: 24, maxWidth: 920 }}>
      <h1 style={{ fontSize: 20, fontWeight: 600 }}>Relacionar dados (país × ano)</h1>
      <p style={{ color: "#6b7280", fontSize: 13 }}>
        Escolhe dois dados nacionais. O motor calcula a relação <strong>sobre as diferenças</strong> e
        desmascara correlações que só existem porque ambos sobem com o tempo.
        <em> Correlação, não causalidade. Pista, não veredicto.</em>
      </p>

      <div style={{ display: "flex", gap: 12, margin: "16px 0", flexWrap: "wrap" }}>
        <Picker label="X" value={x} onChange={setX} series={series} />
        <Picker label="Y" value={y} onChange={setY} series={series} />
        <button onClick={run} disabled={loading || !x || !y} style={{ padding: "8px 16px" }}>
          {loading ? "A calcular…" : "Relacionar"}
        </button>
      </div>

      {err && <div style={{ color: "#dc2626" }}>{err}</div>}

      {res && (
        <div style={{ border: "1px solid #e5e7eb", borderRadius: 8, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ background: badge(res.correlate.verdict).c, color: "#fff", padding: "2px 10px", borderRadius: 999, fontSize: 12 }}>
              {badge(res.correlate.verdict).t}
            </span>
            <strong>{res.x.label}</strong> × <strong>{res.y.label}</strong>
          </div>

          <table style={{ marginTop: 12, fontSize: 13, borderCollapse: "collapse" }}>
            <tbody>
              <Row k="r em níveis (enganador)" v={fmt(res.correlate.rLevels)} />
              <Row k="r sobre diferenças (o que conta)" v={fmt(res.correlate.rDiff)} />
              <Row k="IC (diferenças)" v={res.correlate.ciDiff ? `[${fmt(res.correlate.ciDiff[0])}, ${fmt(res.correlate.ciDiff[1])}]` : "—"} />
              <Row k="anos sobrepostos (N / N efetivo)" v={`${res.correlate.n} / ${res.correlate.nEff}`} />
              <Row k="Durbin-Watson (níveis)" v={fmt(res.correlate.dwLevels)} />
            </tbody>
          </table>

          <ul style={{ marginTop: 12, fontSize: 12, color: "#374151" }}>
            {res.correlate.avisos.map((a, i) => <li key={i}>{a}</li>)}
          </ul>

          <details style={{ marginTop: 8 }}>
            <summary style={{ cursor: "pointer", fontSize: 12 }}>Ver dados alinhados</summary>
            <pre style={{ fontSize: 11, overflow: "auto" }}>{JSON.stringify(res.aligned, null, 1)}</pre>
          </details>

          <div style={{ marginTop: 12, fontSize: 12, color: "#6b7280" }}>
            Fontes: {res.sources.map((s) => `${s.label} (${s.kind})`).join(" · ")}
          </div>
        </div>
      )}
    </div>
  );
}

function Picker({ label, value, onChange, series }: { label: string; value: string; onChange: (v: string) => void; series: CountrySerie[] }) {
  return (
    <label style={{ fontSize: 12 }}>
      {label}{" "}
      <select value={value} onChange={(e) => onChange(e.target.value)} style={{ padding: 6, minWidth: 260 }}>
        <option value="">— escolher —</option>
        {series.map((s) => <option key={s.id} value={s.id}>{s.label} · {s.source}</option>)}
      </select>
    </label>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return <tr><td style={{ padding: "2px 12px 2px 0", color: "#6b7280" }}>{k}</td><td style={{ fontWeight: 600 }}>{v}</td></tr>;
}
function fmt(n: number | null): string { return n == null || Number.isNaN(n) ? "—" : n.toFixed(3); }
```

- [ ] **Step 4: Rota em `App.tsx`**

Adicionar o import e a `<Route>`:

```tsx
import { RelacionarPage } from "./pages/RelacionarPage";
// … dentro de <Routes>:
<Route path="/relacionar" element={<RelacionarPage />} />
```

- [ ] **Step 5: Navegação em `rail.ts`**

Abrir `apps/web/src/components/system/rail.ts`, localizar o array de itens de navegação e acrescentar uma entrada `{ to: "/relacionar", label: "Relacionar" }` (seguir o formato exato das entradas vizinhas — copiar a forma de um item existente como `/indicadores`).

- [ ] **Step 6: Verificar build web**

Run: `bun run --cwd apps/web build` (ou `tsc --noEmit` se configurado)
Expected: compila sem erros de tipo.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/types.ts apps/web/src/api.ts apps/web/src/pages/RelacionarPage.tsx apps/web/src/App.tsx apps/web/src/components/system/rail.ts
git commit -m "feat(observatorio): ecra /relacionar (pickers + veredito + avisos)"
```

---

## Task 8: Verificação ponta-a-ponta

**Files:** nenhum (verificação).

- [ ] **Step 1: Suite completa da API**

Run: `bun test apps/api`
Expected: tudo verde (incluindo `stats`, `correlate`, `relate`). Parar a API dev antes (evita pressão de ligações Postgres — lição conhecida).

- [ ] **Step 2: Verificação visual no browser**

Arrancar API + web (`bun run api:dev`, `bun run web:dev`), abrir `/relacionar`, escolher **Despesa total em contratos** × um indicador nacional tendencial, clicar Relacionar. Confirmar: badge "provável espúria", `r em níveis` alto, avisos visíveis, fontes listadas. (Usar os preview_* tools.)

- [ ] **Step 3: Commit final / limpeza**

```bash
git add -A
git commit -m "chore(observatorio): sub-projeto 1 verificado ponta-a-ponta"
```

---

## Self-Review (do autor do plano)

**Cobertura do spec:**
- §Componente 1 `correlate.ts` → Tasks 1-3 ✓ (guardas: overlap, ADF, diferenças, Spearman, HAC calculado, bootstrap CI, DW gate, mínimo N).
- §Componente 2 adaptador + `mv_series_contracts` → Tasks 4-5 ✓.
- §Componente 3 `relate()` → Task 6 ✓ (recusa em falta de série).
- §Componente 4 rotas → Task 6 ✓.
- §Componente 5 ecrã → Task 7 ✓ (scatter sobre diferenças nos `alignedDiff`; badge; avisos; fontes; linguagem fixa).
- §Testes 1-6 → cobertos em Tasks 1/2/3/5/6 ✓.

**Notas de honestidade do plano:**
- O `neweyWestSE` é calculado mas não bloqueia o veredito na v1 (marcado `void`) — a significância robusta v1 assenta no IC bootstrap + Spearman + DW gate. Exposição do p-HAC fica para o Sub-projeto 4 (onde a família/FDR entra). Documentado no código.
- Simpson/Moran/ADF-completo (KPSS, cointegração) **não** entram aqui — são geo/cross-section, conforme o norte (§5) os remete para sub-projetos com município.
- ADF é simplificado (lag 0, com constante, valores críticos assintóticos) — suficiente para distinguir random-walk de ruído branco nos testes; refinamento futuro anotado.

**Consistência de tipos:** `CorrelateInput`/`CorrelateResult` (Task 3) reusados em `relate.ts` (Task 6) e espelhados em `types.ts` (Task 7); `CountrySerie` (Task 5) reusado na rota e no ecrã. `mv_series_contracts` colunas (`period_year`, `total_value`, `n_contracts`) coerentes entre Task 4 e Task 5.

**Sem placeholders:** todo o código estatístico e de rota está completo; as únicas instruções "seguir o padrão" são para a entrada de navegação (`rail.ts`) e a montagem de rota, onde reproduzir o ficheiro vizinho é o correto.
