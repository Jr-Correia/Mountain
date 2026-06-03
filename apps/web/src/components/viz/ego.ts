import type { Contract } from "../../types";

export interface YearBucket { year: number; count: number; value: number }

/** Agrega contratos por ano de publicação, preenchendo anos em falta a 0. */
export function bucketByYear(contracts: Contract[]): YearBucket[] {
  const m = new Map<number, YearBucket>();
  for (const c of contracts) {
    const y = c.publicationDate ? new Date(c.publicationDate).getFullYear() : NaN;
    if (!Number.isFinite(y)) continue;
    const b = m.get(y) ?? { year: y, count: 0, value: 0 };
    b.count++; b.value += Number(c.valueEur) || 0; // value_eur pode chegar como string → coagir
    m.set(y, b);
  }
  if (m.size === 0) return [];
  const years = [...m.keys()];
  const lo = Math.min(...years), hi = Math.max(...years);
  const out: YearBucket[] = [];
  for (let y = lo; y <= hi; y++) out.push(m.get(y) ?? { year: y, count: 0, value: 0 });
  return out;
}

export interface EgoNodeRaw { id: string; label: string; type: "empresa" | "entidade"; value: number; count: number; flagged: boolean }
export interface EgoGraphRaw { center: string; nodes: EgoNodeRaw[]; links: { source: string; target: string; value?: number }[] }
export interface EgoExploreNode { id: string; label: string; type: "empresa" | "entidade"; sector: string; value: number; count: number; flagged: boolean; isCenter: boolean }
export interface EgoExploreGraph { nodes: EgoExploreNode[]; links: { source: string; target: string; value: number }[]; sectors: string[] }

/** Adapta o ego-graph (/network/ego) ao formato do NetworkGraph, marcando o centro. */
export function egoToExploreGraph(ego: EgoGraphRaw, centerId: string): EgoExploreGraph {
  const nodes = ego.nodes.map((n) => ({
    id: n.id, label: n.label, type: n.type, sector: "Outros",
    value: n.value, count: n.count, flagged: n.flagged, isCenter: n.id === centerId,
  }));
  const links = ego.links.map((l) => ({ source: l.source, target: l.target, value: l.value ?? 0 }));
  return { nodes, links, sectors: ["Outros"] };
}
