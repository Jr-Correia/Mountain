/**
 * Grafo de exploração para a rede 3D: denso (muitos nós) mas com payload leve por
 * nó, colorido por SETOR (derivado do CPV dos contratos, com fallback por nome) e
 * com métricas (valor/contagem) para dimensionar os nós. O detalhe por nó vem
 * on-demand (inspetor) e a vizinhança via /network/ego ao fazer drill-down.
 *
 * Ficheiro próprio (não toca em analysis/graph.ts) — reusa a mv_pair_totals.
 */
import { sql } from "../db/client";
import { getSignals } from "./signals";
import { cached, ANALYSIS_TTL } from "../cache";
import { ensureMatViewsFresh } from "../matviews";
import Graph from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";

export interface ExploreNode {
  id: string;
  label: string;
  type: "empresa" | "entidade";
  sector: string;
  value: number;
  count: number;
  flagged: boolean;
  x?: number; // posição pré-computada no servidor (FA2) — ver computeLayout
  y?: number;
}
export interface ExploreLink { source: string; target: string; value: number; }
export interface ExploreGraph { nodes: ExploreNode[]; links: ExploreLink[]; sectors: string[]; }

const label = (s: string) => s.match(/^\d{9}\s*-\s*(.+)$/)?.[1] ?? s;

// Divisão CPV (2 primeiros dígitos) → setor legível. Baseado na taxonomia oficial CPV.
const SECTOR_BY_DIV: Record<string, string> = {
  "33": "Saúde", "85": "Saúde",
  "45": "Obras", "44": "Obras", "71": "Obras",
  "72": "TI", "30": "TI", "48": "TI", "32": "TI",
  "09": "Energia", "31": "Energia", "65": "Energia",
  "34": "Transportes", "60": "Transportes", "63": "Transportes",
  "80": "Educação",
  "92": "Cultura", "37": "Cultura",
  "15": "Alimentar", "03": "Alimentar", "55": "Alimentar",
  "90": "Ambiente", "24": "Ambiente", "41": "Ambiente",
  "79": "Serviços", "75": "Serviços", "98": "Serviços", "66": "Serviços", "70": "Serviços", "22": "Serviços", "73": "Serviços",
  "50": "Manutenção", "39": "Manutenção", "42": "Manutenção", "38": "Manutenção", "51": "Manutenção", "43": "Manutenção",
  "35": "Defesa",
};
function sectorOfDiv(div: string | null): string {
  return (div && SECTOR_BY_DIV[div]) || "Outros";
}
/** Fallback por palavras-chave no nome quando o nó não tem CPV nos contratos. */
function sectorByName(name: string): string | null {
  const s = name.toLowerCase();
  if (/hospital|sa[úu]de|\bsns\b|cl[íi]nic|enferm|farmac/.test(s)) return "Saúde";
  if (/constru|obras|engenharia/.test(s)) return "Obras";
  if (/escola|universidad|educa|ensino|polit[ée]cnic/.test(s)) return "Educação";
  if (/transport|\bmetro\b|comboio|rodovi[áa]r|infraestruturas de portugal/.test(s)) return "Transportes";
  if (/energia|el[ée]tric|\bedp\b|\bgalp\b/.test(s)) return "Energia";
  return null;
}

/**
 * Layout pré-computado no SERVIDOR (ForceAtlas2 / graphology). A simulação de força
 * de ~6000 nós corre AQUI — uma vez, no job de warm (resultado cacheado) — em vez de
 * na main thread do browser, que a congelava >30s a cada carregamento. O cliente
 * passa a renderizar posições fixas (G6 layout "preset"), sem física.
 * Mutável: escreve n.x/n.y nos nós recebidos.
 */
function computeLayout(nodes: ExploreNode[], links: ExploreLink[]): void {
  const N = nodes.length;
  if (N === 0) return;
  const g = new Graph({ type: "undirected" });
  // FA2 exige x,y iniciais != 0/iguais — dispomos os nós num anel.
  const R = Math.max(150, Math.sqrt(N) * 25);
  nodes.forEach((n, i) => {
    const a = (2 * Math.PI * i) / N;
    g.addNode(n.id, { x: Math.cos(a) * R, y: Math.sin(a) * R });
  });
  for (const l of links) {
    if (l.source === l.target || !g.hasNode(l.source) || !g.hasNode(l.target) || g.hasEdge(l.source, l.target)) continue;
    g.addEdge(l.source, l.target, { weight: l.value > 0 ? Math.log10(l.value + 1) : 1 });
  }
  // O FA2 do graphology (JS) custa ~50ms/iteração a ~1000 nós, por isso mantemos as
  // iterações baixas (chega para um overview legível; o detalhe vem do drill-down).
  const iterations = N > 1200 ? 80 : N > 600 ? 120 : 200;
  forceAtlas2.assign(g, {
    iterations,
    getEdgeWeight: "weight",
    settings: { ...forceAtlas2.inferSettings(g), barnesHutOptimize: N > 500, gravity: 1.2, scalingRatio: 8, adjustSizes: false },
  });
  for (const n of nodes) {
    const attr = g.getNodeAttributes(n.id);
    n.x = Math.round(attr.x);
    n.y = Math.round(attr.y);
  }
}

/**
 * Grafo de exploração: o subgrafo dos top hubs por valor (`pairLimit` pares). Antes
 * trazia ~6000 nós (papa visual + layout impossível no browser); agora ~900 nós bem
 * dispostos (FA2 server-side), com o detalhe a vir do drill-down (/network/ego ao
 * clicar). Cada par gera ~2 nós (com partilha). Cacheado/aquecido.
 */
export async function getExploreGraph(pairLimit = 1200): Promise<ExploreGraph> {
  await ensureMatViewsFresh();
  const topEdges = (await sql`
    SELECT authority, contractor, n, total
    FROM mv_pair_totals
    ORDER BY total DESC NULLS LAST
    LIMIT ${pairLimit}`) as any[];

  const signals = await cached("signals", ANALYSIS_TTL, getSignals);
  const flagged = new Set<string>();
  for (const s of signals) { if (s.authority) flagged.add(s.authority); if (s.contractor) flagged.add(s.contractor); }

  const nodes = new Map<string, ExploreNode>();
  const ensure = (id: string, type: ExploreNode["type"], v: number, c: number) => {
    const n = nodes.get(id) ?? { id, label: label(id), type, sector: "Outros", value: 0, count: 0, flagged: flagged.has(id) };
    n.value += v; n.count += c; nodes.set(id, n);
  };
  const links: ExploreLink[] = [];
  for (const e of topEdges) {
    ensure(e.authority, "entidade", e.total, e.n);
    ensure(e.contractor, "empresa", e.total, e.n);
    links.push({ source: e.authority, target: e.contractor, value: e.total });
  }

  // Setor dominante por nó, a partir da divisão CPV mais usada nos seus contratos.
  const names = [...nodes.keys()];
  if (names.length) {
    const rows = (await sql`
      WITH ids(name) AS (SELECT unnest(${names}::text[]))
      SELECT name, div, sum(k)::int AS k FROM (
        SELECT c.contractor AS name, left(c.cpv,2) AS div, count(*)::int AS k
        FROM contracts c JOIN ids ON c.contractor = ids.name
        WHERE c.cpv IS NOT NULL AND c.cpv <> '' GROUP BY 1, 2
        UNION ALL
        SELECT c.contracting_authority AS name, left(c.cpv,2) AS div, count(*)::int AS k
        FROM contracts c JOIN ids ON c.contracting_authority = ids.name
        WHERE c.cpv IS NOT NULL AND c.cpv <> '' GROUP BY 1, 2
      ) t GROUP BY 1, 2`) as any[];

    const byName = new Map<string, Map<string, number>>();
    for (const r of rows) {
      const sec = sectorOfDiv(r.div);
      const m = byName.get(r.name) ?? new Map<string, number>();
      m.set(sec, (m.get(sec) ?? 0) + r.k);
      byName.set(r.name, m);
    }
    for (const [id, node] of nodes) {
      const m = byName.get(id);
      if (m && m.size) {
        let best = "Outros", bestK = -1;
        for (const [sec, k] of m) if (k > bestK) { best = sec; bestK = k; }
        node.sector = best;
      } else {
        node.sector = sectorByName(node.label) ?? "Outros";
      }
    }
  }

  const nodeArr = [...nodes.values()];
  computeLayout(nodeArr, links); // escreve x,y (FA2) — render estático no cliente
  const sectors = [...new Set(nodeArr.map((n) => n.sector))].sort();
  return { nodes: nodeArr, links, sectors };
}
