import { useEffect, useRef, useState } from "react";
import { Graph } from "@antv/g6";
import { colorOfSector, FLAG_COLOR } from "./colors";
import type { ExploreGraph } from "../../api";

export interface NetworkGraphProps {
  data: ExploreGraph;
  onNodeClick?: (id: string) => void;
  /** "sector" (rede global) ou "type" entidade/empresa (vista ego). */
  colorBy?: "sector" | "type";
  className?: string;
}

const sizeOf = (value: number) => Math.max(6, (Math.log10(value + 1) - 2) * 7);

/**
 * Rede com AntV G6 (FOSS, MIT, sem marca de água): layout de força animado do lado
 * do cliente + render rico. Cor por setor (as minhas cores = legenda), tamanho por
 * valor, rótulos só nos maiores hubs, realce de vizinhos, clique faz drill-down.
 */
export function NetworkGraph({ data, onNodeClick, colorBy = "sector", className = "" }: NetworkGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const onClickRef = useRef(onNodeClick);
  onClickRef.current = onNodeClick;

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

    // rótulo só para os ~45 maiores hubs (por valor) → limpo
    const topIds = new Set([...data.nodes].sort((a, b) => b.value - a.value).slice(0, 45).map((n) => n.id));
    // Posições pré-computadas no servidor (FA2) → render ESTÁTICO, sem simulação de
    // força na main thread (que congelava a página com milhares de nós). Os ego-grafos
    // (pequenos) não trazem x,y → mantêm o layout de força no cliente (é barato).
    const hasPositions = data.nodes.some((n) => (n as any).x != null);
    const nodes = data.nodes.map((n) => ({
      id: n.id,
      style: hasPositions ? { x: (n as any).x as number, y: (n as any).y as number } : undefined,
      data: { label: n.label, sector: n.sector, type: n.type, value: n.value, flagged: n.flagged, isCenter: (n as any).isCenter ?? false },
    }));
    const edges = data.links.map((l, i) => ({ id: `e${i}`, source: l.source, target: l.target }));

    // ego / redes pequenas precisam de muito mais folga; a rede grande (~6k) fica como está
    const small = data.nodes.length < 60;
    const force = small
      ? { collide: { radius: 46 }, manyBody: { strength: -320 }, link: { distance: 170 } }
      : { collide: { radius: 16 }, manyBody: { strength: -34 }, link: { distance: 44 } };

    let graph: Graph | null = null;
    try {
      graph = new Graph({
        container: el,
        autoResize: true,
        data: { nodes, edges },
        node: {
          style: {
            size: (d: any) => (d.data.isCenter ? Math.max(30, sizeOf(d.data.value) * 1.7) : sizeOf(d.data.value)),
            fill: (d: any) => {
              if (d.data.isCenter) return "#f0c674"; // nó central da investigação
              if (d.data.flagged) return FLAG_COLOR;
              if (colorBy === "type") return d.data.type === "entidade" ? "#4ec5b8" : "#d8a64a";
              return colorOfSector(d.data.sector);
            },
            stroke: "#0a0c10",
            lineWidth: 0.5,
            labelText: (d: any) => (d.data.isCenter || topIds.has(d.id) ? d.data.label : undefined),
            labelFill: "#d6dce8",
            labelFontSize: 10,
            labelFontFamily: "IBM Plex Mono, ui-monospace, monospace",
            labelBackground: true,
            labelBackgroundFill: "rgba(10,12,16,0.65)",
            labelBackgroundRadius: 3,
          },
        },
        edge: { style: { stroke: "rgba(120,170,210,0.18)", lineWidth: 0.5 } },
        layout: hasPositions ? { type: "preset" } : { type: "d3-force", ...force },
        behaviors: ["zoom-canvas", "drag-canvas", "drag-element", { type: "hover-activate", degree: 1 }],
        autoFit: "view",
        animation: false,
      });
      const onClick = (e: any) => {
        const id = e?.target?.id ?? e?.itemId;
        if (id) onClickRef.current?.(String(id));
      };
      graph.on("node:click", onClick);
      graph.render();
    } catch (err) {
      console.error("NetworkGraph (G6): falha ao iniciar:", err);
    }

    return () => { try { graph?.destroy(); } catch { /* já destruído */ } };
  }, [ready, data, colorBy]);

  return <div ref={containerRef} className={`relative h-full w-full ${className}`} style={{ background: "#0a0c10" }} />;
}
