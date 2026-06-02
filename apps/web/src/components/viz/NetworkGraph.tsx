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
    if (!containerRef.current) return;
    const graph = buildGraphModel(data);
    const iters = graph.order > 2000 ? 100 : 250;
    try {
      forceAtlas2.assign(graph, { iterations: iters, settings: { gravity: 0.5, scalingRatio: 8, barnesHutOptimize: graph.order > 1000 } });
    } catch { /* layout best-effort */ }
    const renderer = new Sigma(graph, containerRef.current, {
      defaultEdgeColor: "rgba(120,130,150,0.12)",
      labelColor: { color: "#9aa2b1" },
      labelDensity: 0.2,
      labelRenderedSizeThreshold: 8,
    });

    renderer.on("enterNode", ({ node }) => {
      const neighbors = new Set<string>([node, ...graph.neighbors(node)]);
      renderer.setSetting("nodeReducer", (n, attrs) =>
        neighbors.has(n) ? attrs : { ...attrs, color: "#20242c", label: "" });
      renderer.setSetting("edgeReducer", (e, attrs) =>
        graph.hasExtremity(e, node) ? { ...attrs, color: "rgba(216,166,74,0.4)" } : { ...attrs, hidden: true });
    });
    renderer.on("leaveNode", () => {
      renderer.setSetting("nodeReducer", null);
      renderer.setSetting("edgeReducer", null);
    });
    if (onNodeClick) renderer.on("clickNode", ({ node }) => onNodeClick(node));

    return () => { renderer.kill(); };
  }, [data, onNodeClick]);

  return <div ref={containerRef} className={`h-full w-full ${className}`} />;
}
