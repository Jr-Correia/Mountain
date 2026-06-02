import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ForceGraph3D from "react-force-graph-3d";
import { Header } from "../components/Header";
import { getGraph, getEntityContracts } from "../api";
import { eur, entityLabel, signalTypeLabel } from "../format";
import type { Graph, GraphNode, Entity, Contract } from "../types";

const COLOR = { flagged: "#e5575b", empresa: "#d8a64a", entidade: "#4ec5b8", match: "#f0c987" };
const nifOf = (s: string) => s.match(/\b(\d{9})\b/)?.[1] ?? null;

// Vistas pré-definidas: "todos", "só sinalizados", e uma por estratégia de deteção.
const STRATEGY_VIEWS = [
  "fracionamento", "concentracao", "captura_fornecedor", "predominancia_ajuste",
  "perto_limite", "derrapagem", "fim_de_ano", "anomalia_temporal",
] as const;

export function GraphPage() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const fgRef = useRef<any>(null);
  const [dim, setDim] = useState({ w: 800, h: 600 });
  const [graph, setGraph] = useState<Graph>({ nodes: [], links: [] });
  const [view, setView] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [sel, setSel] = useState<GraphNode | null>(null);
  const [entity, setEntity] = useState<Entity | null>(null);
  const [linked, setLinked] = useState<Contract[]>([]);
  const [entLoading, setEntLoading] = useState(false);

  // Só o grafo (top-N por valor + sinalizados) — NÃO carregamos todos os sinais
  // nem todos os contratos; as estratégias por nó vêm já no próprio grafo.
  useEffect(() => {
    getGraph().then((g) => { setGraph(g); setLoading(false); });
  }, []);

  // Mapa nó → estratégias, a partir do que o grafo já traz (node.signalTypes).
  const nodeTypes = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const n of graph.nodes) if (n.signalTypes?.length) m.set(n.id, new Set(n.signalTypes));
    return m;
  }, [graph]);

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

  // Conjunto de nós visíveis conforme a vista escolhida.
  const data = useMemo(() => {
    let nodes = graph.nodes;
    if (view === "flagged") nodes = nodes.filter((n) => n.flagged);
    else if (view !== "all") nodes = nodes.filter((n) => nodeTypes.get(n.id)?.has(view));
    const ids = new Set(nodes.map((n) => n.id));
    const links = graph.links.filter((l: any) => ids.has(l.source) && ids.has(l.target));
    return { nodes: nodes.map((n) => ({ ...n })), links: links.map((l) => ({ ...l })) };
  }, [graph, view, nodeTypes]);

  // reorganiza a câmara ao mudar de vista
  useEffect(() => {
    const fg = fgRef.current;
    if (fg && !loading) setTimeout(() => fg.zoomToFit?.(600, 60), 300);
  }, [view, loading]);

  // zoom do scroll vai para o ponteiro (OrbitControls.zoomToCursor), não para o centro
  useEffect(() => {
    if (loading) return;
    const t = setTimeout(() => {
      const c = fgRef.current?.controls?.();
      if (c) { c.zoomToCursor = true; c.update?.(); }
    }, 400);
    return () => clearTimeout(t);
  }, [loading]);

  const flaggedCount = graph.nodes.filter((n) => n.flagged).length;
  const viewCount = (key: string) =>
    key === "all" ? graph.nodes.length
    : key === "flagged" ? flaggedCount
    : graph.nodes.filter((n) => nodeTypes.get(n.id)?.has(key)).length;
  const colorFor = (n: any) => {
    if (view !== "all" && view !== "flagged") return nodeTypes.get(n.id)?.has(view) ? COLOR.match : "#4a5160";
    return n.flagged ? COLOR.flagged : n.type === "empresa" ? COLOR.empresa : COLOR.entidade;
  };

  return (
    <div className="flex h-dvh flex-col">
      <Header right={<span className="font-mono text-xs tnum">{loading ? "…" : `${data.nodes.length} de ${graph.nodes.length} nós`}</span>} />
      <div ref={wrapRef} className="relative flex-1 overflow-hidden">
        {/* Barra de vistas pré-definidas */}
        {!loading && (
          <div className="pointer-events-auto absolute left-1/2 top-3 z-10 flex max-w-[calc(100%-2rem)] -translate-x-1/2 gap-1.5 overflow-x-auto rounded-full border border-line bg-ink/80 px-2 py-1.5 backdrop-blur">
            <ViewChip active={view === "all"} onClick={() => setView("all")} label="Todos" count={viewCount("all")} />
            <ViewChip active={view === "flagged"} onClick={() => setView("flagged")} label="Sob atenção" count={viewCount("flagged")} flag />
            <span className="mx-0.5 w-px self-stretch bg-line" />
            {STRATEGY_VIEWS.map((t) => (
              <ViewChip key={t} active={view === t} onClick={() => setView(t)} label={signalTypeLabel[t] ?? t} count={viewCount(t)} />
            ))}
          </div>
        )}
        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-muted">A montar a rede…</div>
        ) : (
          <ForceGraph3D
            ref={fgRef}
            width={dim.w} height={dim.h}
            graphData={data}
            backgroundColor="#0a0c10"
            showNavInfo={false}
            controlType="orbit"
            nodeLabel={(n: any) => `${n.label} · ${eur(n.value)} · ${n.count} contrato(s)`}
            nodeColor={colorFor}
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

            {(nodeTypes.get(sel.id)?.size ?? 0) > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {[...(nodeTypes.get(sel.id) ?? [])].map((t) => (
                  <button
                    key={t}
                    onClick={() => setView(t)}
                    className="rounded-full border border-flag/40 bg-flag-soft px-2 py-0.5 text-[10px] text-flag transition hover:bg-flag/20"
                    title="ver esta estratégia na rede"
                  >
                    {signalTypeLabel[t] ?? t}
                  </button>
                ))}
              </div>
            )}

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

function ViewChip({ active, onClick, label, count, flag }: { active: boolean; onClick: () => void; label: string; count: number; flag?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs transition ${
        active
          ? flag ? "bg-flag/20 text-flag" : "bg-gold/20 text-gold"
          : "text-faint hover:text-text"
      }`}
    >
      {label} <span className="font-mono text-[10px] opacity-70 tnum">{count}</span>
    </button>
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
