// Pipeline anti-espúrio para um par de séries país×ano. Levanta PISTAS, nunca
// veredictos causais. Fail-closed: o que não passa todas as guardas não é 'valido'.
import {
  pearson, spearman, diff, linearRegression, durbinWatson,
  adfStationary, neweyWestSE, blockBootstrapCI, autocorr1, std, mean,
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

const N_MIN = 8;
const R_MIN = 0.3;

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

  const rLevels = pearson(xs, ys);
  const reg = linearRegression(xs, ys);
  const dwLevels = durbinWatson(reg.residuals);
  const adf = { x: adfStationary(xs), y: adfStationary(ys) };
  const likelySpurious = (!adf.x || !adf.y) && Math.abs(rLevels) > 0.7 && dwLevels < 1;

  const dxs = diff(xs), dys = diff(ys);
  const rDiff = pearson(dxs, dys);
  const spearmanDiff = spearman(dxs, dys);
  const spearmanOk = Number.isFinite(spearmanDiff) && Math.sign(spearmanDiff) === Math.sign(rDiff) && Math.abs(spearmanDiff) >= R_MIN;

  const ciDiff = blockBootstrapCI(dxs, dys, { seed: 20260607 });
  const a1 = autocorr1(dxs), a2 = autocorr1(dys);
  const nEff = Math.max(2, Math.round(n * (1 - a1 * a2) / (1 + a1 * a2)));
  const zx = dxs.map((v) => (v - mean(dxs)) / (std(dxs) || 1));
  const zy = dys.map((v) => (v - mean(dys)) / (std(dys) || 1));
  void neweyWestSE(zx.map((v, i) => v * zy[i]!), 1);

  const ciCrossesZero = !(ciDiff[0]! * ciDiff[1]! > 0);

  if (likelySpurious) avisos.push("Correlação alta em níveis mas resíduos autocorrelacionados (Durbin-Watson<1) e série não-estacionária — provável espúria (Granger-Newbold). Avaliar em diferenças.");
  if (ciCrossesZero) avisos.push("O intervalo de confiança da correlação (em diferenças) cruza zero.");
  if (!spearmanOk) avisos.push("Spearman sobre diferenças não confirma (sinal divergente ou efeito fraco).");
  avisos.push("Correlação, não causalidade. Pista, não veredicto.");

  let verdict: Verdict;
  if (Math.abs(rDiff) >= R_MIN && spearmanOk && !ciCrossesZero) verdict = "valido";
  else if (likelySpurious || ciCrossesZero || !spearmanOk) verdict = "espuria";
  else verdict = "espuria";

  return { verdict, n, nEff, rLevels, rDiff, ciDiff, spearmanDiff, spearmanOk, dwLevels, adf, avisos };
}
