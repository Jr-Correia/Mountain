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
