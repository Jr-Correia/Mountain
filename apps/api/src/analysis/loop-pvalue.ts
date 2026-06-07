// Proxy p-value para FDR (Sub-projeto 4). Complementa correlate.ts — não substitui o veredito.
import type { CorrelateResult } from "./correlate";
import { fisherPValue } from "./stats";

/** p-value proxy a partir do resultado de correlate (differences, n-1). */
export function pValueFromCorrelate(c: CorrelateResult): number {
  if (c.verdict === "insuficiente" || c.n < 8 || c.rDiff == null) return 1;
  const nDiff = Math.max(2, c.n - 1);
  let p = fisherPValue(c.rDiff, nDiff);
  if (c.verdict === "espuria") p = Math.max(p, 0.25);
  if (c.verdict === "valido" && c.ciDiff && c.ciDiff[0]! * c.ciDiff[1]! > 0) p = Math.min(p, 0.08);
  return p;
}
