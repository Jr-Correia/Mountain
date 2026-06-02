/**
 * Pilar P5 — Centralidade & Comunidades no grafo de contratação.
 *
 * Identifica os "hubs" de poder (nós com mais ligações/valor) e as
 * componentes conexas densas (clusters). Algoritmos puros exportados
 * para facilitar testes sem DB.
 *
 * Funções com DB (loadEdges + cache):
 *  - hubs(limit)       → top nós por grau/força
 *  - communities(min)  → componentes conexas com tamanho >= min
 */

import { loadEdges, type Edge } from "./network";
import { getSignals } from "./signals";
import { cached, ANALYSIS_TTL } from "../cache";

// ── Tipos exportados ──────────────────────────────────────────────────────────

export interface DegreeNode {
  id: string;
  degree: number;   // nº de vizinhos distintos
  value: number;    // soma de value_eur de todas as arestas do nó
  count: number;    // soma de nº de contratos de todas as arestas do nó
}

export interface Component {
  members: string[];
  totalValue: number;
  count: number;
}

export interface RankedCommunity extends Component {
  id: string;    // "comm:<índice>"
  size: number;
}

export interface HubResult {
  id: string;
  label: string;
  type: "entidade" | "empresa";
  degree: number;
  value: number;
  count: number;
  flagged: boolean;
}

export interface CommunityResult {
  id: string;
  size: number;
  members: string[];
  totalValue: number;
  count: number;
}

// ── Utilitários internos ──────────────────────────────────────────────────────

/** Remove prefixo NIF: "123456789 - Câmara..." → "Câmara...". */
const labelOf = (s: string): string => {
  const m = s.match(/^\d{9}\s*-\s*(.+)$/);
  return m ? m[1] : s;
};

/** Determina o tipo de nó (aparece como authority → "entidade"). */
const nodeType = (authoritySet: Set<string>, id: string): "entidade" | "empresa" =>
  authoritySet.has(id) ? "entidade" : "empresa";

// ── Algoritmos PUROS (sem DB — 100 % testáveis) ───────────────────────────────

/**
 * Calcula o grau (número de vizinhos distintos) e a força (soma do valor)
 * de cada nó a partir de um array de arestas.
 *
 * O grafo é tratado como não-dirigido: uma aresta autoridade↔empresa
 * contribui para ambos os nós.
 *
 * @returns Array ordenado por grau desc, desempate por valor desc.
 */
export function degreeCentrality(edges: Edge[]): DegreeNode[] {
  // neighbour set, valor acumulado e count acumulado por nó
  const neighbours = new Map<string, Set<string>>();
  const valueAcc   = new Map<string, number>();
  const countAcc   = new Map<string, number>();

  const accum = (node: string, neighbour: string, value: number, count: number) => {
    if (!neighbours.has(node)) neighbours.set(node, new Set());
    neighbours.get(node)!.add(neighbour);
    valueAcc.set(node, (valueAcc.get(node) ?? 0) + value);
    countAcc.set(node, (countAcc.get(node) ?? 0) + count);
  };

  for (const e of edges) {
    accum(e.authority,  e.contractor, e.value, e.count);
    accum(e.contractor, e.authority,  e.value, e.count);
  }

  const result: DegreeNode[] = [];
  for (const [id, nbSet] of neighbours) {
    result.push({
      id,
      degree: nbSet.size,
      value: valueAcc.get(id) ?? 0,
      count: countAcc.get(id) ?? 0,
    });
  }

  // Ordena por grau desc; desempate por valor desc.
  result.sort((a, b) => b.degree - a.degree || b.value - a.value);
  return result;
}

/**
 * Encontra as componentes conexas do grafo não-dirigido via union-find
 * (path compression + union by rank).
 *
 * @returns Array de Component, cada um com os ids dos membros e agregados.
 */
export function connectedComponents(edges: Edge[]): Component[] {
  const parent = new Map<string, string>();
  const rank   = new Map<string, number>();

  const ensure = (x: string) => {
    if (!parent.has(x)) { parent.set(x, x); rank.set(x, 0); }
  };

  const find = (x: string): string => {
    ensure(x);
    while (parent.get(x) !== x) {
      // Path compression (halving)
      const p = parent.get(x)!;
      parent.set(x, parent.get(p) ?? p);
      x = parent.get(x)!;
    }
    return x;
  };

  const union = (a: string, b: string) => {
    ensure(a); ensure(b);
    const ra = find(a), rb = find(b);
    if (ra === rb) return;
    const rankA = rank.get(ra) ?? 0;
    const rankB = rank.get(rb) ?? 0;
    if (rankA < rankB) { parent.set(ra, rb); }
    else if (rankA > rankB) { parent.set(rb, ra); }
    else { parent.set(rb, ra); rank.set(ra, rankA + 1); }
  };

  // Regista todos os nós e une pares ligados por arestas.
  for (const e of edges) {
    ensure(e.authority);
    ensure(e.contractor);
    union(e.authority, e.contractor);
  }

  // Acumula valor e count por componente.
  const groups    = new Map<string, string[]>();
  const valueAcc  = new Map<string, number>();
  const countAcc  = new Map<string, number>();

  // Primeiro, agrupa os membros.
  for (const node of parent.keys()) {
    const root = find(node);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root)!.push(node);
  }

  // Depois, agrega valor e count a partir das arestas.
  for (const e of edges) {
    const root = find(e.authority); // ambos têm o mesmo root
    valueAcc.set(root, (valueAcc.get(root) ?? 0) + e.value);
    countAcc.set(root, (countAcc.get(root) ?? 0) + e.count);
  }

  const components: Component[] = [];
  for (const [root, members] of groups) {
    components.push({
      members,
      totalValue: valueAcc.get(root) ?? 0,
      count: countAcc.get(root) ?? 0,
    });
  }

  return components;
}

/**
 * Filtra componentes por tamanho mínimo e máximo, e devolve-as ordenadas por
 * totalValue desc, com um id estável e o campo `size`.
 *
 * Componentes gigantes (ex.: > 200 membros) NÃO são anéis suspeitos — são o
 * mercado geral interligado. O parâmetro `maxSize` (default 200) exclui-as
 * para reduzir ruído. A maior componente real pode ter 3000+ membros e seria
 * um falso positivo óbvio sem este filtro.
 *
 * @param components - resultado de connectedComponents()
 * @param minSize    - tamanho mínimo (número de membros); default chamado é 3
 * @param maxSize    - tamanho máximo (número de membros); default 200
 */
export function rankCommunities(
  components: Component[],
  minSize: number,
  maxSize = 200,
): RankedCommunity[] {
  return components
    .filter((c) => c.members.length >= minSize && c.members.length <= maxSize)
    .sort((a, b) => b.totalValue - a.totalValue || b.members.length - a.members.length)
    .map((c, i) => ({
      id: `comm:${i}`,
      size: c.members.length,
      members: c.members,
      totalValue: c.totalValue,
      count: c.count,
    }));
}

// ── Funções com DB ────────────────────────────────────────────────────────────

/**
 * Devolve os `limit` nós com maior grau (hubs de contratação).
 * Marca `flagged=true` se o nó estiver presente em algum sinal.
 * O resultado é cacheado 24h.
 */
export async function hubs(limit = 20): Promise<HubResult[]> {
  return cached(`centrality:hubs:${limit}`, ANALYSIS_TTL, async () => {
    const [edges, signals] = await Promise.all([
      loadEdges(),
      getSignals(),
    ]);

    // Conjunto de entidades/empresas sinalizadas.
    const flaggedSet = new Set<string>();
    for (const s of signals) {
      if (s.authority)  flaggedSet.add(s.authority);
      if (s.contractor) flaggedSet.add(s.contractor);
    }

    // Conjunto de authorities para determinar o tipo de nó.
    const authoritySet = new Set<string>(edges.map((e) => e.authority));

    const ranked = degreeCentrality(edges);

    return ranked.slice(0, limit).map((n) => ({
      id:      n.id,
      label:   labelOf(n.id),
      type:    nodeType(authoritySet, n.id),
      degree:  n.degree,
      value:   n.value,
      count:   n.count,
      flagged: flaggedSet.has(n.id),
    }));
  });
}

/**
 * Devolve as componentes conexas com pelo menos `minSize` membros e no máximo
 * `maxSize` membros, ordenadas por valor total desc.
 * Componentes gigantes (> maxSize, default 200) representam o mercado geral
 * interligado — não são anéis suspeitos e são excluídas para reduzir ruído.
 * O resultado é cacheado 24h.
 */
export async function communities(minSize = 3, maxSize = 200): Promise<CommunityResult[]> {
  return cached(`centrality:communities:${minSize}:${maxSize}`, ANALYSIS_TTL, async () => {
    const edges = await loadEdges();
    const components = connectedComponents(edges);
    const ranked = rankCommunities(components, minSize, maxSize);

    return ranked.map((c) => ({
      id:         c.id,
      size:       c.size,
      members:    c.members.map(labelOf),
      totalValue: c.totalValue,
      count:      c.count,
    }));
  });
}
