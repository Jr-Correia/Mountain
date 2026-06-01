import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ForceGraph3D from "react-force-graph-3d";
import { Header } from "../components/Header";
import { getGraph } from "../api";
import { eur, entityLabel } from "../format";
import type { Graph, GraphNode } from "../types";

const COLOR = {
  flagged: "#e5575b",
  empresa: "#d8a64a",
  entidade: "#4ec5b8",
};

export function GraphPage() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<any>(null);
  const [dim, setDim] = useState({ w: 800, h: 600 });
  const [graph, setGraph] = useState<Graph>({ nodes: [], links: [] });
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState<GraphNode | null>(null);

  useEffect(() => { getGraph().then((g) => { setGraph(g); setLoading(false); }); }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => setDim({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // clone para o force-graph poder mutar os objetos sem afetar o estado
  const data = useMemo(
    () => ({ nodes: graph.nodes.map((n) => ({ ...n })), links: graph.links.map((l) => ({ ...l })) }),
    [graph]
  );

  const flaggedCount = graph.nodes.filter((n) => n.flagged).length;

  return (
    <div className="flex h-dvh flex-col">
      <Header right={<span className="font-mono text-xs tnum">{loading ? "…" : `${graph.nodes.length} entidades`}</span>} />
      <div ref={wrapRef} className="relative flex-1 overflow-hidden">
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-muted">A montar a rede…</div>
        ) : (
          <ForceGraph3D
            ref={fgRef}
            width={dim.w}
            height={dim.h}
            graphData={data}
            backgroundColor="#0a0c10"
            showNavInfo={false}
            nodeLabel={(n: any) => `${n.label} · ${eur(n.value)} · ${n.count} contrato(s)`}
            nodeColor={(n: any) => (n.flagged ? COLOR.flagged : n.type === "empresa" ? COLOR.empresa : COLOR.entidade)}
            nodeVal={(n: any) => 1 + Math.log10((n.value || 0) + 1)}
            nodeOpacity={0.95}
            nodeResolution={16}
            linkColor={(l: any) => (l.flagged ? "rgba(229,87,91,0.8)" : "rgba(120,130,150,0.25)")}
            linkWidth={(l: any) => (l.flagged ? 1.2 : 0.4)}
            linkDirectionalParticles={(l: any) => (l.flagged ? 4 : 0)}
            linkDirectionalParticleWidth={2}
            linkDirectionalParticleSpeed={0.006}
            linkDirectionalParticleColor={() => "#f0c987"}
            onNodeClick={(n: any) => setSel(n as GraphNode)}
            onBackgroundClick={() => setSel(null)}
          />
        )}

        {/* Legenda */}
        <div className="pointer-events-none absolute bottom-4 left-4 rounded-lg border border-line bg-ink/70 px-3 py-2 text-xs backdrop-blur">
          <div className="mb-1 text-[10px] uppercase tracking-wider text-faint">Legenda</div>
          <LegendDot color={COLOR.entidade} label="Entidade pública" />
          <LegendDot color={COLOR.empresa} label="Empresa" />
          <LegendDot color={COLOR.flagged} label="Em sinais (atenção)" />
          {flaggedCount > 0 && <div className="mt-1 text-[10px] text-faint">{flaggedCount} sob atenção · partículas = ligação suspeita</div>}
        </div>

        {/* Inspetor */}
        {sel && (
          <div className="absolute right-4 top-4 w-72 rounded-xl border border-line bg-surface/90 p-4 backdrop-blur rise">
            <div className="mb-2 flex items-center justify-between">
              <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wider ${sel.flagged ? "border-flag/40 bg-flag-soft text-flag" : "border-line text-muted"}`}>
                {sel.type === "empresa" ? "Empresa" : "Entidade pública"}{sel.flagged ? " · atenção" : ""}
              </span>
              <button onClick={() => setSel(null)} className="text-faint transition hover:text-text">✕</button>
            </div>
            <h3 className="font-display text-base font-semibold leading-tight text-text">{sel.label}</h3>
            <dl className="mt-3 space-y-1.5 text-sm">
              <Row k="Valor total" v={eur(sel.value)} />
              <Row k="Contratos" v={String(sel.count)} />
            </dl>
            <Link
              to={`/explorar?${sel.type === "empresa" ? "contractor" : "authority"}=${encodeURIComponent(entityLabel(sel.label))}`}
              className="mt-3 inline-block text-xs text-muted underline-offset-2 transition hover:text-gold hover:underline"
            >
              ver contratos →
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <div className="flex items-center gap-2 text-muted">
      <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: color }} />
      {label}
    </div>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-faint">{k}</dt>
      <dd className="font-mono text-text tnum">{v}</dd>
    </div>
  );
}
