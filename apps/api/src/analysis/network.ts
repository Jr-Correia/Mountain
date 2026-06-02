/**
 * Pilar P5 — Rede/grafo de relações (ego-graph + caminhos mais curtos).
 *
 * Estrutura separada de graph.ts (que permanece intacta). Aqui focamo-nos em:
 *  - carregar arestas brutas da DB (loadEdges, cacheada)
 *  - algoritmos puros sobre grafos em memória (egoGraph, shortestPath)
 *  - funções de alto nível com resolução por nome parcial (ego, path)
 */

import { sql } from "../db/client";
import { cached, ANALYSIS_TTL } from "../cache";

// ── Tipos ─────────────────────────────────────────────────────────────────────

export interface Edge {
  authority: string;  // contracting_authority (nó "entidade")
  contractor: string; // contractor           (nó "empresa")
  value: number;      // sum(value_eur)
  count: number;      // nº de contratos
}

export interface NetNode {
  id: string;
  label: string;
  type: "entidade" | "empresa";
  value: number;
  count: number;
  flagged: boolean;
}

export interface NetLink {
  source: string;
  target: string;
  value: number;
  count: number;
}

export interface NetGraph {
  nodes: NetNode[];
  links: NetLink[];
}

export interface PathResult {
  found: boolean;
  nodes: Pick<NetNode, "id" | "label" | "type">[];
  links: { source: string; target: string }[];
}

// ── Utilitários ───────────────────────────────────────────────────────────────

/** Remove prefixo NIF do rótulo (ex. "123456789 - Câmara..." → "Câmara..."). */
const labelOf = (s: string): string => {
  const m = s.match(/^\d{9}\s*-\s*(.+)$/);
  return m ? m[1] : s;
};

/**
 * Constrói lista de adjacência bidirecional a partir de um array de arestas.
 * Cada entrada mapeia um nó para os seus vizinhos e o peso agregado.
 */
export function buildAdjacency(edges: Edge[]): Map<string, Map<string, { value: number; count: number }>> {
  const adj = new Map<string, Map<string, { value: number; count: number }>>();

  const add = (from: string, to: string, value: number, count: number) => {
    if (!adj.has(from)) adj.set(from, new Map());
    const nb = adj.get(from)!;
    const cur = nb.get(to);
    if (cur) {
      cur.value += value;
      cur.count += count;
    } else {
      nb.set(to, { value, count });
    }
  };

  for (const e of edges) {
    add(e.authority, e.contractor, e.value, e.count);
    add(e.contractor, e.authority, e.value, e.count);
  }

  return adj;
}

// ── Algoritmos puros (sem DB — 100% testáveis) ────────────────────────────────

/**
 * BFS a partir de `center` até `depth` saltos.
 * Devolve os nós e as arestas *originais* que ligam nós alcançados.
 *
 * @param edges   - array completo de arestas (Edge[])
 * @param center  - id do nó central (exacto)
 * @param depth   - profundidade máxima (1–3)
 */
export function egoGraph(
  edges: Edge[],
  center: string,
  depth: number
): { reachedNodes: Set<string>; reachedEdges: Edge[] } {
  const adj = buildAdjacency(edges);
  const visited = new Set<string>();
  let frontier = [center];
  visited.add(center);

  for (let d = 0; d < depth; d++) {
    const next: string[] = [];
    for (const node of frontier) {
      for (const nb of adj.get(node)?.keys() ?? []) {
        if (!visited.has(nb)) {
          visited.add(nb);
          next.push(nb);
        }
      }
    }
    frontier = next;
    if (frontier.length === 0) break;
  }

  // Filtra só as arestas cujos dois extremos foram alcançados.
  const reachedEdges = edges.filter(
    (e) => visited.has(e.authority) && visited.has(e.contractor)
  );

  return { reachedNodes: visited, reachedEdges };
}

/**
 * BFS para o caminho mais curto entre `from` e `to` num grafo não-dirigido.
 * Devolve a sequência de ids e se foi encontrado.
 *
 * @param edges - array completo de arestas (Edge[])
 * @param from  - id do nó origem (exacto)
 * @param to    - id do nó destino (exacto)
 */
export function shortestPath(
  edges: Edge[],
  from: string,
  to: string
): { found: boolean; path: string[] } {
  if (from === to) return { found: true, path: [from] };

  const adj = buildAdjacency(edges);
  const visited = new Set<string>([from]);
  // Fila de [nó, caminho até aqui]
  const queue: [string, string[]][] = [[from, [from]]];

  while (queue.length > 0) {
    const [cur, curPath] = queue.shift()!;
    for (const nb of adj.get(cur)?.keys() ?? []) {
      if (nb === to) return { found: true, path: [...curPath, nb] };
      if (!visited.has(nb)) {
        visited.add(nb);
        queue.push([nb, [...curPath, nb]]);
      }
    }
  }

  return { found: false, path: [] };
}

// ── Funções com DB ────────────────────────────────────────────────────────────

/** Limite de arestas a carregar — suficiente para grafos nacionais sem explodir a memória. */
const EDGE_LIMIT = 5000;

/**
 * Carrega as arestas autoridade↔fornecedor da tabela `contracts`.
 * Agrupa por par e ordena por valor total. Resultado cacheado 24h.
 */
export async function loadEdges(): Promise<Edge[]> {
  return cached("network:edges", ANALYSIS_TTL, async () => {
    const rows = (await sql`
      SELECT
        contracting_authority AS authority,
        contractor,
        count(*)::int         AS count,
        sum(value_eur)::float AS value
      FROM contracts
      WHERE
        contracting_authority IS NOT NULL
        AND contractor          IS NOT NULL
        AND value_eur           IS NOT NULL
      GROUP BY contracting_authority, contractor
      ORDER BY sum(value_eur) DESC NULLS LAST
      LIMIT ${EDGE_LIMIT}
    `) as any[];

    return rows.map((r) => ({
      authority: r.authority as string,
      contractor: r.contractor as string,
      value: Number(r.value),
      count: Number(r.count),
    }));
  });
}

/**
 * Resolve o nó "centro" por correspondência parcial (case-insensitive) sobre
 * os ids das arestas carregadas. Devolve o primeiro match (ou undefined).
 */
function resolveNode(edges: Edge[], query: string): string | undefined {
  const q = query.toLowerCase();
  for (const e of edges) {
    if (e.authority.toLowerCase().includes(q)) return e.authority;
    if (e.contractor.toLowerCase().includes(q)) return e.contractor;
  }
  return undefined;
}

/** Determina o tipo de um nó a partir das arestas (aparece como authority → "entidade"). */
function nodeType(edges: Edge[], id: string): "entidade" | "empresa" {
  return edges.some((e) => e.authority === id) ? "entidade" : "empresa";
}

/**
 * Ego-graph de alto nível: resolve o centro por nome parcial, executa BFS e
 * devolve o shape esperado pela UI. Limita a `maxNodes` para não rebentar o browser.
 */
export async function ego(
  node: string,
  depth: number,
  maxNodes = 150
): Promise<NetGraph | { error: string }> {
  const edges = await loadEdges();
  const center = resolveNode(edges, node);
  if (!center) return { error: `Nó não encontrado para query: "${node}"` };

  const { reachedNodes, reachedEdges } = egoGraph(edges, center, depth);

  // Se ultrapassar o limite, filtra os nós com mais valor (mantém sempre o centro).
  let nodeIds = [...reachedNodes];
  if (nodeIds.length > maxNodes) {
    // Calcula valor total por nó.
    const nodeValue = new Map<string, number>();
    for (const e of reachedEdges) {
      nodeValue.set(e.authority, (nodeValue.get(e.authority) ?? 0) + e.value);
      nodeValue.set(e.contractor, (nodeValue.get(e.contractor) ?? 0) + e.value);
    }
    nodeIds = nodeIds
      .sort((a, b) => {
        if (a === center) return -1;
        if (b === center) return 1;
        return (nodeValue.get(b) ?? 0) - (nodeValue.get(a) ?? 0);
      })
      .slice(0, maxNodes);
    const kept = new Set(nodeIds);
    // Filtra arestas para só incluir os dois extremos mantidos.
    reachedEdges.splice(
      0,
      reachedEdges.length,
      ...reachedEdges.filter((e) => kept.has(e.authority) && kept.has(e.contractor))
    );
  }

  const kept = new Set(nodeIds);

  // Agrega valor e count por nó.
  const nodeAgg = new Map<string, { value: number; count: number }>();
  for (const e of reachedEdges) {
    for (const id of [e.authority, e.contractor]) {
      const cur = nodeAgg.get(id) ?? { value: 0, count: 0 };
      cur.value += e.value;
      cur.count += e.count;
      nodeAgg.set(id, cur);
    }
  }

  const nodes: NetNode[] = nodeIds.map((id) => {
    const agg = nodeAgg.get(id) ?? { value: 0, count: 0 };
    return {
      id,
      label: labelOf(id),
      type: nodeType(edges, id),
      value: agg.value,
      count: agg.count,
      flagged: false, // TODO: integrar sinais quando necessário
    };
  });

  const links: NetLink[] = reachedEdges
    .filter((e) => kept.has(e.authority) && kept.has(e.contractor))
    .map((e) => ({
      source: e.authority,
      target: e.contractor,
      value: e.value,
      count: e.count,
    }));

  return { nodes, links };
}

/**
 * Caminho mais curto entre dois nós, resolvidos por nome parcial.
 */
export async function path(from: string, to: string): Promise<PathResult | { error: string }> {
  const edges = await loadEdges();
  const fromId = resolveNode(edges, from);
  const toId = resolveNode(edges, to);

  if (!fromId) return { error: `Nó não encontrado para query: "${from}"` };
  if (!toId) return { error: `Nó não encontrado para query: "${to}"` };

  const { found, path: pathIds } = shortestPath(edges, fromId, toId);

  const nodes = pathIds.map((id) => ({
    id,
    label: labelOf(id),
    type: nodeType(edges, id),
  }));

  const links: { source: string; target: string }[] = [];
  for (let i = 0; i < pathIds.length - 1; i++) {
    links.push({ source: pathIds[i], target: pathIds[i + 1] });
  }

  return { found, nodes, links };
}
