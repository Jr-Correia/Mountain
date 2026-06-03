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

export interface ExploreNode {
  id: string;
  label: string;
  type: "empresa" | "entidade";
  sector: string;
  value: number;
  count: number;
  flagged: boolean;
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
 * Grafo denso para exploração. `pairLimit` controla quantos pares (relações) por
 * valor são carregados — cada par gera ~2 nós (com partilha). Cacheado/aquecido.
 */
export async function getExploreGraph(pairLimit = 30000): Promise<ExploreGraph> {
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

  const sectors = [...new Set([...nodes.values()].map((n) => n.sector))].sort();
  return { nodes: [...nodes.values()], links, sectors };
}
