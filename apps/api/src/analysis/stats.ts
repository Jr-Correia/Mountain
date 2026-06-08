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
  if (dx === 0 || dy === 0) return NaN;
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
    const avg = (i + j) / 2 + 1;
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
 * Teste ADF simplificado (com constante, sem tendência), lag 0.
 * Devolve true se REJEITA a raiz unitária (série estacionária) a 10%.
 */
export function adfStationary(xs: number[], alpha: 0.01 | 0.05 | 0.10 = 0.10): boolean {
  const n = xs.length;
  if (n < 10) return false;
  const yLag = xs.slice(0, n - 1);
  const dy = diff(xs);
  const reg = linearRegression(yLag, dy);
  const mx = mean(yLag);
  let sxx = 0;
  for (const v of yLag) sxx += (v - mx) ** 2;
  const k = 2;
  const sse = reg.residuals.reduce((s, e) => s + e * e, 0);
  const sigma2 = sse / (dy.length - k);
  const seBeta = Math.sqrt(sigma2 / sxx);
  if (!Number.isFinite(seBeta) || seBeta === 0) return false;
  const tStat = reg.slope / seBeta;
  const crit = alpha === 0.01 ? -3.43 : alpha === 0.05 ? -2.86 : -2.57;
  return tStat < crit;
}

/** Erro-padrão Newey-West (HAC) da média de uma série. */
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
    const w = 1 - l / (lag + 1);
    variance += 2 * w * g;
  }
  return Math.sqrt(Math.max(variance, 0) / n);
}

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** IC do r por block-bootstrap (preserva autocorrelação). */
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

/** IC do r por transformação z de Fisher (assintótico). */
export function fisherZci(r: number, n: number, conf = 0.95): [number, number] {
  if (n < 4 || Math.abs(r) >= 1) return [r, r];
  const z = 0.5 * Math.log((1 + r) / (1 - r));
  const se = 1 / Math.sqrt(n - 3);
  const zc = conf === 0.95 ? 1.959963985 : 2.575829304;
  const lo = z - zc * se, hi = z + zc * se;
  const back = (v: number) => (Math.exp(2 * v) - 1) / (Math.exp(2 * v) + 1);
  return [back(lo), back(hi)];
}

/** CDF da normal padrão (aproximação Abramowitz & Stegun). */
export function normalCdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989423 * Math.exp(-x * x / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x >= 0 ? 1 - p : p;
}

/** p-value bilateral aproximado para r de Pearson (n ≥ 4). */
export function fisherPValue(r: number, n: number): number {
  if (n < 4 || !Number.isFinite(r) || Math.abs(r) >= 1) return 1;
  const t = r * Math.sqrt((n - 2) / (1 - r * r));
  return Math.min(1, Math.max(0, 2 * (1 - normalCdf(Math.abs(t)))));
}

/**
 * Benjamini-Hochberg FDR sobre uma família de p-values (ordem de entrada preservada).
 * Devolve q-values na mesma ordem dos p-values de entrada.
 */
export function benjaminiHochberg(pValues: number[]): number[] {
  const m = pValues.length;
  if (m === 0) return [];
  const indexed = pValues.map((p, i) => ({ p: Math.min(1, Math.max(0, p)), i }))
    .sort((a, b) => a.p - b.p);
  const q = new Array<number>(m).fill(1);
  let minQ = 1;
  for (let k = m; k >= 1; k--) {
    const { p, i } = indexed[k - 1]!;
    minQ = Math.min(minQ, (p * m) / k);
    q[i] = minQ;
  }
  return q;
}
