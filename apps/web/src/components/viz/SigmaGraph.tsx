import { useEffect, useRef, useState } from "react";
import Graph from "graphology";
import Sigma from "sigma";
import { colorOfSector, FLAG_COLOR } from "./colors";
import { entityLabel } from "../../format";
import type { ExploreGraph } from "../../api";

export interface SigmaGraphProps {
  data: ExploreGraph;
  onNodeClick?: (id: string) => void;
  colorBy?: "sector" | "type";
  className?: string;
}

// Abaixo disto (ex.: vista ego), mostra os nós direto — não vale a pena agregar.
const AREAS_THRESHOLD = 150;
const nodeSize = (v: number) => Math.max(2, Math.min(22, (Math.log10(v + 1) - 2) * 3.2));

/**
 * Grafo em WebGL com Sigma.js (MIT, SEM marca de água; ecossistema graphology).
 *
 * Semantic zoom / revelação progressiva:
 *  - grafo grande → começa na vista de ÁREAS (uma bolha por setor, dimensão = valor
 *    agregado, arestas = ligações inter-setor). Clicar numa área ABRE os nós desse
 *    setor. "← Áreas" volta atrás.
 *  - dentro de um setor (ou grafo pequeno/ego) → mostra os nós; clicar num nó faz
 *    drill-down (onNodeClick).
 * Mostra-se só o essencial primeiro; o detalhe abre-se conforme se navega. Usa as
 * posições x,y do servidor (FA2) e deriva o rótulo do id (não vem no payload).
 */
export function SigmaGraph({ data, onNodeClick, colorBy = "sector", className = "" }: SigmaGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null); // setor aberto; null = áreas
  const onClickRef = useRef(onNodeClick);
  onClickRef.current = onNodeClick;

  const bigGraph = data.nodes.length > AREAS_THRESHOLD;

  // novos dados (ex.: drill-down no GraphPage) → volta à vista de áreas
  useEffect(() => { setExpanded(null); }, [data]);

  // espera o container ter dimensões (senão o WebGL inicia a 0x0)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const check = () => { if (el.clientHeight > 0 && el.clientWidth > 0) setReady(true); };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !ready || data.nodes.length === 0) return;
    const showAreas = bigGraph && expanded === null;

    const graph = new Graph();

    if (showAreas) {
      // ── Vista de ÁREAS: agrega por setor ──────────────────────────────────
      const bySector = new Map<string, { value: number; count: number }>();
      for (const n of data.nodes) {
        const s = n.sector || "Outros";
        const e = bySector.get(s) ?? { value: 0, count: 0 };
        e.value += n.value; e.count++; bySector.set(s, e);
      }
      const sectors = [...bySector.keys()];
      const maxVal = Math.max(1, ...sectors.map((s) => bySector.get(s)!.value));
      const R = 300;
      sectors.forEach((s, i) => {
        const ang = (2 * Math.PI * i) / sectors.length - Math.PI / 2;
        const v = bySector.get(s)!;
        graph.addNode(s, {
          x: Math.cos(ang) * R, y: Math.sin(ang) * R,
          size: 12 + 40 * Math.sqrt(v.value / maxVal),
          color: colorOfSector(s),
          label: s + " · " + v.count,
        });
      });
      // arestas inter-setor (peso = nº de ligações que cruzam setores)
      const id2sec = new Map(data.nodes.map((n) => [n.id, n.sector || "Outros"]));
      const cross = new Map<string, number>();
      for (const l of data.links) {
        const a = id2sec.get(l.source), b = id2sec.get(l.target);
        if (!a || !b || a === b) continue;
        const k = a < b ? a + "\t" + b : b + "\t" + a;
        cross.set(k, (cross.get(k) ?? 0) + 1);
      }
      for (const [k, w] of cross) {
        const parts = k.split("\t");
        if (graph.hasNode(parts[0]) && graph.hasNode(parts[1]) && !graph.hasEdge(parts[0], parts[1])) {
          try { graph.addEdge(parts[0], parts[1], { size: Math.min(5, 0.4 + Math.log10(w + 1) * 1.5) }); } catch { /* dup */ }
        }
      }
    } else {
      // ── Vista de NÓS (todos, ou só do setor expandido) ────────────────────
      const list = expanded ? data.nodes.filter((n) => (n.sector || "Outros") === expanded) : data.nodes;
      const ids = new Set(list.map((n) => n.id));
      for (const n of list) {
        const nx = (n as any).x, ny = (n as any).y;
        graph.addNode(n.id, {
          x: typeof nx === "number" ? nx : Math.cos(graph.order) * 100,
          y: typeof ny === "number" ? ny : Math.sin(graph.order) * 100,
          size: nodeSize(n.value),
          color: n.flagged ? FLAG_COLOR
            : colorBy === "type" ? (n.type === "entidade" ? "#4ec5b8" : "#d8a64a")
              : colorOfSector(n.sector),
          label: entityLabel(n.id),
        });
      }
      let ei = 0;
      for (const l of data.links) {
        if (ids.has(l.source) && ids.has(l.target) && l.source !== l.target && !graph.hasEdge(l.source, l.target)) {
          try { graph.addEdgeWithKey("e" + ei++, l.source, l.target, { size: 0.4 }); } catch { /* dup */ }
        }
      }
    }

    let hovered: string | null = null;
    let renderer: Sigma | null = null;
    try {
      renderer = new Sigma(graph, el, {
        renderLabels: true,
        // áreas: rotula todas (poucas, são um menu); nós: LOD (só os grandes no ecrã)
        labelRenderedSizeThreshold: showAreas ? 0 : 14,
        labelDensity: showAreas ? 1 : 0.7,
        labelGridCellSize: 60,
        labelColor: { color: "#d6dce8" },
        labelFont: "IBM Plex Mono, ui-monospace, monospace",
        labelSize: showAreas ? 13 : 11,
        defaultEdgeColor: "rgba(120,170,210,0.14)",
        hideEdgesOnMove: true,
        hideLabelsOnMove: !showAreas,
        minCameraRatio: 0.05,
        maxCameraRatio: 10,
        nodeReducer: (node, d) => {
          if (!hovered) return d;
          if (node === hovered || graph.areNeighbors(node, hovered)) return d;
          return { ...d, color: "rgba(120,130,150,0.12)", label: "" };
        },
        edgeReducer: (edge, d) => {
          if (!hovered) return d;
          return graph.extremities(edge).includes(hovered)
            ? { ...d, color: "rgba(150,200,240,0.55)", size: showAreas ? 3 : 0.9, zIndex: 1 }
            : { ...d, hidden: true };
        },
      });
      renderer.on("clickNode", ({ node }) => {
        if (showAreas) setExpanded(String(node));        // clicar área → abrir setor
        else onClickRef.current?.(String(node));          // clicar nó → drill-down
      });
      renderer.on("enterNode", ({ node }) => { hovered = node; el.style.cursor = "pointer"; renderer!.refresh(); });
      renderer.on("leaveNode", () => { hovered = null; el.style.cursor = "default"; renderer!.refresh(); });
    } catch (err) {
      console.error("SigmaGraph: falha ao iniciar WebGL:", err);
    }

    return () => { try { renderer?.kill(); } catch { /* já morto */ } };
  }, [ready, data, colorBy, expanded, bigGraph]);

  return (
    <div className={`relative h-full w-full ${className}`}>
      <div ref={containerRef} className="h-full w-full" style={{ background: "#0a0c10" }} />
      {bigGraph && expanded && (
        <button onClick={() => setExpanded(null)}
          className="kbtn absolute left-3 top-3 z-10 bg-ink/80 backdrop-blur">← Áreas</button>
      )}
      {bigGraph && !expanded && (
        <div className="pointer-events-none absolute left-3 top-3 z-10 rounded border border-line bg-ink/70 px-2.5 py-1 text-[11px] text-faint backdrop-blur">
          Clica numa área para abrir os nós
        </div>
      )}
    </div>
  );
}
