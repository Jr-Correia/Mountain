import { sql } from "../db/client";
import { getSignals } from "./signals";

export interface GraphNode {
  id: string;
  label: string;
  type: "empresa" | "entidade";
  value: number;
  count: number;
  flagged: boolean;
}
export interface GraphLink {
  source: string;
  target: string;
  value: number;
  count: number;
  flagged: boolean;
}
export interface Graph {
  nodes: GraphNode[];
  links: GraphLink[];
}

const label = (s: string) => {
  const m = s.match(/^\d{9}\s*-\s*(.+)$/);
  return m ? m[1] : s;
};

/**
 * Constrói o grafo entidade↔empresa a partir dos contratos, marcando o que
 * aparece nos sinais. Limitado às maiores relações por valor — num dataset
 * nacional há dezenas de milhar de pares; o grafo mostra os mais relevantes.
 */
export async function getGraph(limit = 200): Promise<Graph> {
  const edges = await sql`
    SELECT contracting_authority AS authority, contractor,
      count(*)::int AS n, sum(value_eur)::float AS total
    FROM contracts
    WHERE contracting_authority IS NOT NULL AND contractor IS NOT NULL AND value_eur IS NOT NULL
    GROUP BY contracting_authority, contractor
    ORDER BY sum(value_eur) DESC NULLS LAST
    LIMIT ${limit}`;

  const signals = await getSignals();
  const flagged = new Set<string>();
  for (const s of signals) {
    if (s.authority) flagged.add(s.authority);
    if (s.contractor) flagged.add(s.contractor);
  }

  const nodes = new Map<string, GraphNode>();
  const ensure = (id: string, type: GraphNode["type"], value: number, count: number) => {
    const n = nodes.get(id) ?? { id, label: label(id), type, value: 0, count: 0, flagged: flagged.has(id) };
    n.value += value;
    n.count += count;
    nodes.set(id, n);
  };

  const links: GraphLink[] = [];
  for (const e of edges as any[]) {
    ensure(e.authority, "entidade", e.total, e.n);
    ensure(e.contractor, "empresa", e.total, e.n);
    links.push({
      source: e.authority,
      target: e.contractor,
      value: e.total,
      count: e.n,
      flagged: flagged.has(e.authority) && flagged.has(e.contractor),
    });
  }

  return { nodes: [...nodes.values()], links };
}
