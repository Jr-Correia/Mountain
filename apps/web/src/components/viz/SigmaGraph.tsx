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

// Tamanho do nó (px) por valor adjudicado — escala logarítmica.
const sizeOf = (value: number) => Math.max(2, Math.min(22, (Math.log10(value + 1) - 2) * 3.2));

/**
 * Render do grafo em WebGL com Sigma.js (FOSS/MIT, SEM marca de água; mesmo
 * ecossistema do graphology que já usamos). Escala para dezenas de milhares de nós
 * na GPU. Usa as posições x,y pré-computadas no servidor (FA2) — zero física no
 * cliente. O rótulo é DERIVADO do id (entityLabel) e não vem no payload (dados ao
 * essencial). Sigma faz LOD de rótulos nativo (só rotula os maiores conforme o zoom).
 */
export function SigmaGraph({ data, onNodeClick, colorBy = "sector", className = "" }: SigmaGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const onClickRef = useRef(onNodeClick);
  onClickRef.current = onNodeClick;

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

    const graph = new Graph();
    for (const n of data.nodes) {
      const nx = (n as any).x, ny = (n as any).y;
      graph.addNode(n.id, {
        x: typeof nx === "number" ? nx : Math.cos(graph.order) * 100,
        y: typeof ny === "number" ? ny : Math.sin(graph.order) * 100,
        size: sizeOf(n.value),
        color: n.flagged ? FLAG_COLOR
          : colorBy === "type" ? (n.type === "entidade" ? "#4ec5b8" : "#d8a64a")
            : colorOfSector(n.sector),
        label: entityLabel(n.id),
      });
    }
    let ei = 0;
    for (const l of data.links) {
      if (graph.hasNode(l.source) && graph.hasNode(l.target) && l.source !== l.target && !graph.hasEdge(l.source, l.target)) {
        try { graph.addEdgeWithKey("e" + ei++, l.source, l.target, { size: 0.4 }); } catch { /* duplicado */ }
      }
    }

    let hovered: string | null = null;
    let renderer: Sigma | null = null;
    try {
      renderer = new Sigma(graph, el, {
        renderLabels: true,
        labelRenderedSizeThreshold: 14, // LOD: só rotula nós grandes no ecrã (declutter)
        labelDensity: 0.7,
        labelGridCellSize: 60,
        labelColor: { color: "#d6dce8" },
        labelFont: "IBM Plex Mono, ui-monospace, monospace",
        labelSize: 11,
        defaultEdgeColor: "rgba(120,170,210,0.14)",
        hideEdgesOnMove: true,  // perf: esconde arestas durante pan/zoom (volta ao parar)
        hideLabelsOnMove: true,
        minCameraRatio: 0.05,
        maxCameraRatio: 10,
        // realce de vizinhança ao passar o rato
        nodeReducer: (node, d) => {
          if (!hovered) return d;
          if (node === hovered || graph.areNeighbors(node, hovered)) return d;
          return { ...d, color: "rgba(120,130,150,0.12)", label: "" };
        },
        edgeReducer: (edge, d) => {
          if (!hovered) return d;
          return graph.extremities(edge).includes(hovered)
            ? { ...d, color: "rgba(150,200,240,0.55)", size: 0.9, zIndex: 1 }
            : { ...d, hidden: true };
        },
      });
      renderer.on("clickNode", ({ node }) => onClickRef.current?.(String(node)));
      renderer.on("enterNode", ({ node }) => { hovered = node; el.style.cursor = "pointer"; renderer!.refresh(); });
      renderer.on("leaveNode", () => { hovered = null; el.style.cursor = "default"; renderer!.refresh(); });
    } catch (err) {
      console.error("SigmaGraph: falha ao iniciar WebGL:", err);
    }

    return () => { try { renderer?.kill(); } catch { /* já morto */ } };
  }, [ready, data, colorBy]);

  return <div ref={containerRef} className={`relative h-full w-full ${className}`} style={{ background: "#0a0c10" }} />;
}
