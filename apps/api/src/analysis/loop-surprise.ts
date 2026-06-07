// Score de "surpresa" code-only (Sub-projeto 4) — prioriza domínios distintos e |r| forte pós-FDR.
export function surpriseScore(
  xSource: string, ySource: string, rDiff: number | null, qValue: number | null,
): number {
  if (rDiff == null) return 0;
  const q = qValue ?? 1;
  const domainBonus = xSource !== ySource ? 1.2 : 1;
  return Math.abs(rDiff) * (1 - Math.min(1, q)) * domainBonus;
}
