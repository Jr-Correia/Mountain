import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ForceGraph3D from "react-force-graph-3d";
import { Header } from "../components/Header";
import { getGraph, getEntityContracts } from "../api";
import { eur, entityLabel } from "../format";
import type { Graph, GraphNode, Entity, Contract } from "../types";

const COLOR = { flagged: "#e5575b", empresa: "#d8a64a", entidade: "#4ec5b8" };
const nifOf = (s: string) => s.match(/\b(\d{9})\b/)?.[1] ?? null;

export function GraphPage() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<any>(null);
  const [dim, setDim] = useState({ w: 800, h: 600 });
  const [graph, setGraph] = useState<Graph>({ nodes: [], links: [] });
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState<GraphNode | null>(null);
  const [entity, setEntity] = useState<Entity | null>(null);
  const [linked, setLinked] = useState<Contract[]>([]);
  const [entLoading, setEntLoading] = useState(false);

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

  // ao selecionar um nó, vai buscar a entidade real (IMPIC) + contratos ligados por NIF
  useEffect(() => {
    setEntity(null); setLinked([]);
    if (!sel) return;
    const nif = nifOf(sel.id);
    if (!nif) return;
    let alive = true;
    setEntLoading(true);
    getEntityContracts(nif)
      .then((r) => { if (alive) { setEntity(r.entity ?? null); setLinked(r.contracts ?? []); } })
      .catch(() => { if (alive) { setEntity(null); setLinked([]); } })
      .finally(() => { if (alive) setEntLoading(false); });
    return () => { alive = false; };
  }, [sel]);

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
            width={dim.w} height={dim.h}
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

        {/* Inspetor — interligação grafo ↔ entidade ↔ contratos */}
        {sel && (
          <div className="absolute right-4 top-4 max-h-[calc(100dvh-120px)] w-80 overflow-y-auto rounded-xl border border-line bg-surface/95 p-4 backdrop-blur rise">
            <div className="mb-2 flex items-center justify-between">
              <span className={`rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-wider ${sel.flagged ? "border-flag/40 bg-flag-soft text-flag" : "border-line text-muted"}`}>
                {sel.type === "empresa" ? "Empresa" : "Entidade pública"}{sel.flagged ? " · atenção" : ""}
              </span>
              <button onClick={() => setSel(null)} className="text-faint transition hover:text-text">✕</button>
            </div>
            <h3 className="font-display text-base font-semibold leading-tight text-text">{entityLabel(sel.label)}</h3>

            {entity && (
              <div className="mt-3 rounded-lg border border-line bg-ink-2/60 p-3">
                <div className="mb-1.5 text-[10px] uppercase tracking-wider text-faint">Registo IMPIC (todos os anos)</div>
                <dl className="space-y-1 text-sm">
                  {entity.nif && <Row k="NIF" v={entity.nif} />}
                  {entity.country && entity.country !== "Portugal" && <Row k="País" v={entity.country} />}
                  <Row k="Total contratos" v={String(entity.numContracts)} />
                  {entity.asContractorValue > 0 && <Row k="Como adjudicatário" v={`${eur(entity.asContractorValue)} (${entity.asContractorCount})`} />}
                  {entity.asAuthorityValue > 0 && <Row k="Como adjudicante" v={`${eur(entity.asAuthorityValue)} (${entity.asAuthorityCount})`} />}
                </dl>
              </div>
            )}

            <div className="mt-3">
              <div className="mb-1.5 text-[10px] uppercase tracking-wider text-faint">
                Contratos ligados {linked.length > 0 && `(${linked.length})`}
              </div>
              {entLoading ? (
                <p className="text-xs text-muted">a ligar…</p>
              ) : linked.length === 0 ? (
                <p className="text-xs text-faint">Sem contratos no dataset carregado{nifOf(sel.id) ? "" : " (sem NIF)"}.</p>
              ) : (
                <ul className="space-y-1.5">
                  {linked.slice(0, 6).map((c) => (
                    <li key={c.id} className="text-xs">
                      <Link to={`/contratos/${c.id}`} className="text-text underline-offset-2 transition hover:text-gold hover:underline">
                        {(c.objectDescription ?? "(sem objeto)").slice(0, 60)}
                      </Link>
                      <span className="ml-1 font-mono text-faint tnum">{eur(c.valueEur)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <Link
              to={`/explorar?${sel.type === "empresa" ? "contractor" : "authority"}=${encodeURIComponent(entityLabel(sel.label))}`}
              className="mt-3 inline-block text-xs text-muted underline-offset-2 transition hover:text-gold hover:underline"
            >
              ver todos no explorador →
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
    <div className="flex items-center justify-between gap-2">
      <dt className="shrink-0 text-faint">{k}</dt>
      <dd className="truncate text-right font-mono text-text tnum">{v}</dd>
    </div>
  );
}
