import type { MunicipalityImpact } from "../../types";

export interface DistrictRisk {
  district: string; lng: number; lat: number;
  spending: number; signals: number; count: number; tension: number;
}

/** Aggregate municipality impact rows up to district level, keeping only districts
 *  with a known centroid. `tension` = worst (max) municipality tension in the district. */
export function aggregateByDistrict(
  society: MunicipalityImpact[],
  centroids: Record<string, [number, number]>,
): DistrictRisk[] {
  const acc = new Map<string, DistrictRisk>();
  for (const m of society) {
    const key = m.region ?? "";
    const c = centroids[key];
    if (!c) continue;
    const cur = acc.get(key) ?? { district: key, lng: c[0], lat: c[1], spending: 0, signals: 0, count: 0, tension: 0 };
    cur.spending += m.totalSpending || 0;
    cur.signals += m.signalCount || 0;
    cur.count += m.contractCount || 0;
    cur.tension = Math.max(cur.tension, m.tensionIndex || 0);
    acc.set(key, cur);
  }
  return [...acc.values()];
}
