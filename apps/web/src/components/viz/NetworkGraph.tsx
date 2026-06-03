import { useEffect, useRef, useState } from "react";
import Graph from "graphology";
import Sigma from "sigma";
import { colorOfSector, FLAG_COLOR } from "./colors";
import type { ExploreGraph } from "../../api";

export interface NetworkGraphProps {
  data: ExploreGraph;
  onNodeClick?: (id: string) => void;
  className?: string;
}

const sizeOf = (value: number) => Math.max(2, (Math.log10(value + 1) - 2) * 3.2);

/**
 * Rede (Sigma, WebGL): desenha as posições JÁ pré-calculadas no servidor (FA2
 * cacheado). O cliente nunca calcula layout → nunca congela, render fiável.
 * Cor por setor (as minhas cores, iguais à legenda), tamanho por valor, rótulos
 * nos hubs, realce de vizinhos ao passar o rato, clique faz drill-down.
 */
export function NetworkGraph({ data, onNodeClick, className = "" }: NetworkGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const onClickRef = useRef(onNodeClick);
  onClickRef.current = onNodeClick;

  // size-gate: o Sigma rebenta com "container has no height" se montar a 0px;
  // só montamos quando o ResizeObserver confirma dimensão real.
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
    let renderer: Sigma | null = null;
    try {
      const g = new Graph({ type: "undirected", multi: false, allowSelfLoops: false });
      data.nodes.forEach((n, i) => {
        if (g.hasNode(n.id)) return;
        g.addNode(n.id, {
          label: n.label,
          x: n.x ?? Math.cos(i) * 10, // posição do servidor (fallback defensivo)
          y: n.y ?? Math.sin(i) * 10,
          size: sizeOf(n.value),
          color: n.flagged ? FLAG_COLOR : colorOfSector(n.sector),
        });
      });
      for (const l of data.links) {
        if (g.hasNode(l.source) && g.hasNode(l.target) && !g.hasEdge(l.source, l.target)) {
          g.addEdge(l.source, l.target, { color: "rgba(120,170,210,0.22)" });
        }
      }

      renderer = new Sigma(g, el, {
        allowInvalidContainer: true,
        defaultEdgeColor: "rgba(120,170,210,0.22)",
        labelFont: "'IBM Plex Mono', ui-monospace, monospace",
        labelColor: { color: "#d6dce8" },
        labelSize: 11,
        labelWeight: "600",
        labelDensity: 0.5,
        labelGridCellSize: 150,
        labelRenderedSizeThreshold: 16, // só os maiores hubs ganham rótulo
        zIndex: true,
        minCameraRatio: 0.05,
        maxCameraRatio: 16,
      });
      const r = renderer;
      r.getCamera().animatedReset({ duration: 0 }); // enquadra (posições já finais)

      r.on("enterNode", ({ node }) => {
        const focus = new Set<string>([node, ...g.neighbors(node)]);
        r.setSetting("nodeReducer", (nd, attrs) =>
          focus.has(nd) ? { ...attrs, zIndex: 1 } : { ...attrs, color: "#1b2026", label: "", zIndex: 0 });
        r.setSetting("edgeReducer", (e, attrs) =>
          g.hasExtremity(e, node) ? { ...attrs, color: "rgba(216,166,74,0.6)", zIndex: 1 } : { ...attrs, hidden: true });
      });
      r.on("leaveNode", () => {
        r.setSetting("nodeReducer", null);
        r.setSetting("edgeReducer", null);
      });
      r.on("clickNode", ({ node }) => onClickRef.current?.(node));
    } catch (e) {
      console.error("NetworkGraph (Sigma): falha ao iniciar:", e);
    }
    return () => { renderer?.kill(); };
  }, [ready, data]);

  return (
    <div className={`relative h-full w-full ${className}`}>
      <div ref={containerRef} className="absolute inset-0" />
      {(!ready || data.nodes.length === 0) && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-muted">a montar a rede…</div>
      )}
    </div>
  );
}
