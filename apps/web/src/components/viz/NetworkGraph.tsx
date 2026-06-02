import { useEffect, useRef } from "react";
import Sigma from "sigma";
import forceAtlas2 from "graphology-layout-forceatlas2";
import { buildGraphModel } from "./graph-model";
import type { ExploreGraph } from "../../api";

export interface NetworkGraphProps {
  data: ExploreGraph;
  onNodeClick?: (id: string) => void;
  className?: string;
}

export function NetworkGraph({ data, onNodeClick, className = "" }: NetworkGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || data.nodes.length === 0) return;
    let renderer: Sigma | null = null;
    try {
      const graph = buildGraphModel(data);
      const iters = graph.order > 2000 ? 100 : 250;
      try {
        forceAtlas2.assign(graph, { iterations: iters, settings: { gravity: 0.5, scalingRatio: 8, barnesHutOptimize: graph.order > 1000 } });
      } catch { /* layout best-effort */ }
      const r = new Sigma(graph, el, {
        defaultEdgeColor: "rgba(120,130,150,0.12)",
        labelColor: { color: "#9aa2b1" },
        labelDensity: 0.2,
        labelRenderedSizeThreshold: 8,
      });
      renderer = r;
      r.on("enterNode", ({ node }) => {
        const neighbors = new Set<string>([node, ...graph.neighbors(node)]);
        r.setSetting("nodeReducer", (n, attrs) => (neighbors.has(n) ? attrs : { ...attrs, color: "#20242c", label: "" }));
        r.setSetting("edgeReducer", (e, attrs) => (graph.hasExtremity(e, node) ? { ...attrs, color: "rgba(216,166,74,0.4)" } : { ...attrs, hidden: true }));
      });
      r.on("leaveNode", () => {
        r.setSetting("nodeReducer", null);
        r.setSetting("edgeReducer", null);
      });
      if (onNodeClick) r.on("clickNode", ({ node }) => onNodeClick(node));
    } catch (e) {
      // Nunca deixar uma falha do Sigma derrubar a app inteira — regista e segue.
      console.error("NetworkGraph: falha ao iniciar o Sigma:", e);
    }
    return () => { renderer?.kill(); };
  }, [data, onNodeClick]);

  return <div ref={containerRef} className={`h-full w-full ${className}`} />;
}
