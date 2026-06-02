import { useEffect, useRef } from "react";
import Sigma from "sigma";
import FA2Layout from "graphology-layout-forceatlas2/worker";
import { inferSettings } from "graphology-layout-forceatlas2";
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
    let layout: FA2Layout | null = null;
    let stopTimer: ReturnType<typeof setTimeout> | undefined;

    try {
      const graph = buildGraphModel(data);

      renderer = new Sigma(graph, el, {
        // o container pode ainda não ter altura no 1.º mount (flex a assentar) —
        // o Sigma inicia na mesma e redesenha quando o container ganha tamanho.
        allowInvalidContainer: true,
        // arestas ténues — a estrutura lê-se pelos aglomerados, não pelas linhas
        defaultEdgeColor: "rgba(130,140,160,0.07)",
        labelFont: "'IBM Plex Mono', ui-monospace, monospace",
        labelColor: { color: "#d6dce8" },
        labelSize: 11,
        labelWeight: "600",
        labelDensity: 0.6,
        labelGridCellSize: 140,
        labelRenderedSizeThreshold: 14, // só os maiores hubs ganham rótulo (limpo)
        zIndex: true, // nós grandes desenham por cima dos pequenos
        minCameraRatio: 0.04,
        maxCameraRatio: 14,
      });
      const r = renderer;

      // Layout de força ANIMADO, fora da main-thread (não congela mesmo com ~17k nós).
      // Os nós espalham-se em movimento → recupera a sensação "viva" do 3D.
      const settings = { ...inferSettings(graph), adjustSizes: true, gravity: 1.2, barnesHutOptimize: graph.order > 2000 };
      layout = new FA2Layout(graph, { settings });
      layout.start();
      const settleMs = graph.order > 20000 ? 6500 : graph.order > 8000 ? 4500 : 3000;
      stopTimer = setTimeout(() => {
        layout?.stop();
        r.refresh();
        r.getCamera().animatedReset({ duration: 700 }); // enquadra todo o grafo
      }, settleMs);

      // Realce ao passar o rato: nó + vizinhos em destaque, o resto esbatido.
      r.on("enterNode", ({ node }) => {
        const focus = new Set<string>([node, ...graph.neighbors(node)]);
        r.setSetting("nodeReducer", (n, attrs) =>
          focus.has(n) ? { ...attrs, zIndex: 1 } : { ...attrs, color: "#1b2026", label: "", zIndex: 0 });
        r.setSetting("edgeReducer", (e, attrs) =>
          graph.hasExtremity(e, node) ? { ...attrs, color: "rgba(216,166,74,0.55)", zIndex: 1 } : { ...attrs, hidden: true });
      });
      r.on("leaveNode", () => {
        r.setSetting("nodeReducer", null);
        r.setSetting("edgeReducer", null);
      });

      r.on("clickNode", ({ node }) => onNodeClick?.(node));
    } catch (e) {
      // Nunca deixar uma falha do Sigma derrubar a app inteira — regista e segue.
      console.error("NetworkGraph: falha ao iniciar o Sigma:", e);
    }

    return () => {
      if (stopTimer) clearTimeout(stopTimer);
      try { layout?.kill(); } catch { /* ignora */ }
      renderer?.kill();
    };
  }, [data, onNodeClick]);

  return <div ref={containerRef} className={`h-full w-full ${className}`} />;
}
