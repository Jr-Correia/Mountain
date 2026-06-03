import Graph from "graphology";
import louvain from "graphology-communities-louvain";
import type { ExploreGraph } from "../../api";
import { colorOfSector, FLAG_COLOR } from "./colors";

// Hierarquia de tamanho com mais contraste: hubs grandes destacam-se (≈2 → ≈19).
const sizeOf = (value: number) => Math.max(2, (Math.log10(value + 1) - 2) * 3.2);

/** Build a graphology graph with deterministic circular seed positions, sizes,
 *  sector/flag colors and Louvain communities. WebGL-free → unit-testable. */
export function buildGraphModel(explore: ExploreGraph): Graph {
  const g = new Graph({ type: "undirected", multi: false, allowSelfLoops: false });
  const n = explore.nodes.length || 1;
  const GOLDEN = Math.PI * (3 - Math.sqrt(5));
  explore.nodes.forEach((node, i) => {
    // seed em DISCO (phyllotaxis) — preenche a área e dá ao FA2 um bom arranque.
    // Um seed em anel deixava o grafo num anel oco (FA2 não o consegue colapsar).
    const radius = Math.sqrt((i + 0.5) / n) * 100;
    const a = i * GOLDEN;
    if (!g.hasNode(node.id)) {
      g.addNode(node.id, {
        label: node.label,
        x: Math.cos(a) * radius,
        y: Math.sin(a) * radius,
        size: sizeOf(node.value),
        color: node.flagged ? FLAG_COLOR : colorOfSector(node.sector),
        sector: node.sector,
        flagged: node.flagged,
        nodeType: node.type,
        value: node.value,
        count: node.count,
      });
    }
  });
  for (const l of explore.links) {
    if (g.hasNode(l.source) && g.hasNode(l.target) && !g.hasEdge(l.source, l.target)) {
      g.addEdge(l.source, l.target, { weight: l.value, color: "rgba(120,130,150,0.15)" });
    }
  }
  try { louvain.assign(g, { resolution: 1 }); } catch { /* graphs with 0 edges */ }
  return g;
}
