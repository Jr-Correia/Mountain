import type { YearBucket } from "./ego";

/** Converte o `byYear` de /coverage em YearBucket[] (reaproveita o <Timeline/>),
 *  preenchendo anos em falta a zero. `value` = valor total (altura da barra). */
export function coverageYearBuckets(byYear: { year: number; count: number; totalValue: number }[]): YearBucket[] {
  if (byYear.length === 0) return [];
  const m = new Map<number, YearBucket>();
  for (const r of byYear) m.set(r.year, { year: r.year, count: r.count, value: r.totalValue });
  const years = [...m.keys()];
  const lo = Math.min(...years), hi = Math.max(...years);
  const out: YearBucket[] = [];
  for (let y = lo; y <= hi; y++) out.push(m.get(y) ?? { year: y, count: 0, value: 0 });
  return out;
}
