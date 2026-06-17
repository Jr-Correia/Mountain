import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { NetworkGraph } from "../components/viz/NetworkGraph";
import { Net2D } from "../components/viz/Net2D";
import { SigmaGraph } from "../components/viz/SigmaGraph";
import { SegControl } from "../components/system/charts";
import { getExploreGraph, getNetworkEgo, getEntityContracts } from "../api";
import type { ExploreGraph, ExploreNode } from "../api";
import { eur, entityLabel } from "../format";
import type { Entity, Contract } from "../types";

const SECTOR_COLOR: Record<string, string> = {
  "Saúde": "#4ec5b8", "Obras": "#d8a64a", "TI": "#7c9cff", "Energia": "#f0a35e",
  "Transportes": "#b07cff", "Educação": "#6ec5e9", "Cultura": "#e09bd0", "Alimentar": "#9ccc65",
  "Ambiente": "#66bb8a", "Serviços": "#c0a8e0", "Manutenção": "#c9a87c", "Defesa": "#8a9bb0", "Outros": "#6a7180",
};
const colorOfSector = (s: string) => SECTOR_COLOR[s] ?? "#6a7180";
const nifOf = (s: string) => s.match(/\b(\d{9})\b/)?.[1] ?? null;
const GRAPH_MODES: [string, string][] = [["webgl", "WebGL"], ["g6", "Detalhada"], ["canvas", "Teia"]];

type View = { nodes: ExploreNode[]; links: { source: string; target: string }[]; label: string };

export function GraphPage() {
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState("webgl");
  const [base, setBase] = useState<ExploreGraph>({ nodes: [], links: [], sectors: [] });
  const [stack, setStack] = useState<View[]>([]);
  const [sectorFilter, setSectorFilter] = useState<string | null>(null);
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<ExploreNode | null>(null);
  const [entity, setEntity] = useState<Entity | null>(null);
  const [linked, setLinked] = useState<Contract[]>([]);
  const [entLoading, setEntLoading] = useState(false);

  const [pairLimit, setPairLimit] = useState(300);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let alive = true;
    const expanding = pairLimit > 300;
    if (expanding) setLoadingMore(true);
    else setLoading(true);
    getExploreGraph({ limit: pairLimit }).then((g) => {
      if (!alive) return;
      setBase(g);
      setLoading(false);
      setLoadingMore(false);
    });
    return () => { alive = false; };
  }, [pairLimit]);

  function expandGraph() {
    if (pairLimit >= 1200 || loadingMore) return;
    setPairLimit((l) => Math.min(l + 300, 1200));
  }

  const adjacency = useMemo(() => {
    const m = new Map<string, Set<string>>();
    const add = (a: string, b: string) => { (m.get(a) ?? m.set(a, new Set()).get(a)!).add(b); };
    for (const l of base.links) { add(l.source, l.target); add(l.target, l.source); }
    return m;
  }, [base]);
  const nodeById = useMemo(() => new Map(base.nodes.map((n) => [n.id, n])), [base]);

  function drillInto(node: ExploreNode) {
    const neigh = adjacency.get(node.id) ?? new Set<string>();
    const ids = new Set<string>([node.id, ...neigh]);
    const nodes = [...ids].map((id) => nodeById.get(id)).filter(Boolean) as ExploreNode[];
    if (nodes.length <= 1) { void egoInto(node.label); return; }
    const links = base.links.filter((l) => ids.has(l.source) && ids.has(l.target));
    setStack((s) => [...s, { nodes, links, label: node.label }]);
  }
  async function egoInto(term: string) {
    setBusy(true);
    try {
      const g = await getNetworkEgo(term, 1);
      const nodes = g.nodes.map((n) => ({ ...n, sector: nodeById.get(n.id)?.sector ?? "Outros" } as ExploreNode));
      setStack((s) => [...s, { nodes, links: g.links, label: term }]);
    } finally { setBusy(false); }
  }
  function back() { setStack((s) => s.slice(0, -1)); setSel(null); }
  function reset() { setStack([]); setSel(null); }
  function search(term: string) {
    const t = term.trim(); if (!t) return;
    const hit = base.nodes.find((n) => n.label.toLowerCase().includes(t.toLowerCase()));
    if (hit) drillInto(hit); else void egoInto(t);
  }

  const current = stack[stack.length - 1] ?? null;
  const data = useMemo(() => {
    if (current) return { nodes: current.nodes.map((n) => ({ ...n })), links: current.links.map((l) => ({ ...l })) };
    let nodes = base.nodes;
    if (flaggedOnly) nodes = nodes.filter((n) => n.flagged);
    if (sectorFilter) nodes = nodes.filter((n) => n.sector === sectorFilter);
    const ids = new Set(nodes.map((n) => n.id));
    const links = base.links.filter((l) => ids.has(l.source) && ids.has(l.target));
    return { nodes: nodes.map((n) => ({ ...n })), links: links.map((l) => ({ ...l })) };
  }, [base, current, flaggedOnly, sectorFilter]);

  useEffect(() => {
    setEntity(null); setLinked([]);
    if (!sel) return;
    const nif = nifOf(sel.id); if (!nif) return;
    let alive = true; setEntLoading(true);
    getEntityContracts(nif, { limit: 25 })
      .then((r) => { if (alive) { setEntity(r.entity ?? null); setLinked(r.contracts ?? []); } })
      .catch(() => { if (alive) { setEntity(null); setLinked([]); } })
      .finally(() => { if (alive) setEntLoading(false); });
    return () => { alive = false; };
  }, [sel]);

  const sectorsPresent = useMemo(() => [...new Set(base.nodes.map((n) => n.sector))].sort((a, b) => a.localeCompare(b)), [base]);

  return (
    <div className="relative h-full w-full">
      {/* Controlo: pesquisa + toggle + navegação */}
      <div className="pointer-events-auto absolute left-3 top-3 z-20 flex items-center gap-1.5">
        <form onSubmit={(e) => { e.preventDefault(); search(query); }} className="flex items-center gap-1 border border-line bg-ink/80 px-2 py-1 backdrop-blur">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Procurar entidade…"
            className="w-40 bg-transparent px-1.5 py-0.5 text-xs text-text placeholder:text-faint focus:outline-none sm:w-52" />
          <button type="submit" className="font-mono text-[11px] text-gold">{busy ? "…" : "focar"}</button>
        </form>
        <SegControl value={mode} options={GRAPH_MODES} onChange={setMode} />
        {current && (
          <>
            <button onClick={back} className="kbtn" title="voltar um nível">← VOLTAR</button>
            <button onClick={reset} className="kbtn" title="rede completa">✕ REDE</button>
          </>
        )}
      </div>

      {!loading && !current && (
        <div className="pointer-events-auto absolute right-3 top-3 z-20 flex flex-col items-end gap-1.5">
          <button onClick={() => setFlaggedOnly((v) => !v)} className={`kbtn ${flaggedOnly ? "on" : ""}`}>⚠ SOB ATENÇÃO</button>
          {pairLimit < 1200 && (
            <button onClick={expandGraph} disabled={loadingMore} className="kbtn">
              {loadingMore ? "…" : `+ REDE (${pairLimit}→${Math.min(pairLimit + 300, 1200)} pares)`}
            </button>
          )}
        </div>
      )}

      {loading ? (
        <div className="flex h-full items-center justify-center text-sm text-muted">A montar a rede…</div>
      ) : mode === "canvas" ? (
        <Net2D
          nodes={data.nodes.map((n) => ({ id: n.id, label: n.label, type: n.type, value: n.value, flagged: n.flagged }))}
          links={data.links}
          focusId={sel?.id ?? null}
          onPick={(id) => { const n = id ? data.nodes.find((x) => x.id === id) : null; setSel(n ?? null); if (n) drillInto(n); }}
        />
      ) : mode === "webgl" ? (
        <SigmaGraph
          data={{ nodes: data.nodes, links: data.links, sectors: base.sectors }}
          onNodeClick={(id) => { const n = data.nodes.find((x) => x.id === id); if (n) { setSel(n); drillInto(n); } }}
        />
      ) : (
        <NetworkGraph
          data={{ nodes: data.nodes, links: data.links, sectors: base.sectors }}
          onNodeClick={(id) => { const n = data.nodes.find((x) => x.id === id); if (n) { setSel(n); drillInto(n); } }}
        />
      )}

      {/* Legenda de setores (G6/WebGL + vista base) */}
      {!loading && (mode === "g6" || mode === "webgl") && (
        <div className="pointer-events-auto absolute bottom-4 left-4 z-20 max-w-[220px] border border-line bg-ink/75 p-3 text-xs backdrop-blur">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-wider text-faint">Setor (cor)</span>
            {sectorFilter && <button onClick={() => setSectorFilter(null)} className="text-[10px] text-gold hover:underline">limpar</button>}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {sectorsPresent.map((s) => (
              <button key={s} disabled={!!current} onClick={() => setSectorFilter(sectorFilter === s ? null : s)}
                className={`flex items-center gap-1.5 text-left transition ${current ? "opacity-50" : "hover:text-text"} ${sectorFilter && sectorFilter !== s ? "opacity-40" : ""}`}>
                <span className="inline-block h-2.5 w-2.5" style={{ background: colorOfSector(s) }} />
                <span className={sectorFilter === s ? "text-text" : "text-muted"}>{s}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Inspetor */}
      {sel && (
        <div className="absolute right-4 top-16 z-20 max-h-[calc(100%-90px)] w-80 overflow-y-auto border border-line bg-surface/95 p-4 backdrop-blur fade">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="chip">{sel.type === "empresa" ? "EMPRESA" : "ENTIDADE"}{sel.flagged ? " · ⚠" : ""}</span>
            <button onClick={() => setSel(null)} className="text-faint transition hover:text-text">✕</button>
          </div>
          <h3 className="font-display text-base font-semibold leading-tight text-text">{entityLabel(sel.label)}</h3>
          <div className="mt-1 font-mono text-[11px] text-faint">{eur(sel.value)} · {sel.count} contrato(s)</div>
          {entity && (
            <div className="mt-3 border border-line bg-ink-2/60 p-3">
              <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-faint">Registo IMPIC</div>
              <div className="space-y-1 text-sm">
                {entity.nif && <Row k="NIF" v={entity.nif} />}
                <Row k="Total contratos" v={String(entity.numContracts)} />
                {entity.asContractorValue > 0 && <Row k="Como adjudicatário" v={`${eur(entity.asContractorValue)} (${entity.asContractorCount})`} />}
                {entity.asAuthorityValue > 0 && <Row k="Como adjudicante" v={`${eur(entity.asAuthorityValue)} (${entity.asAuthorityCount})`} />}
              </div>
            </div>
          )}
          <div className="mt-3">
            <div className="mb-1.5 font-mono text-[10px] uppercase tracking-wider text-faint">Contratos ligados {linked.length > 0 && `(${linked.length})`}</div>
            {entLoading ? <p className="text-xs text-muted">a ligar…</p>
              : linked.length === 0 ? <p className="text-xs text-faint">Sem contratos no dataset{nifOf(sel.id) ? "" : " (sem NIF)"}.</p>
                : (<ul className="space-y-1.5">
                  {linked.slice(0, 6).map((c) => (
                    <li key={c.id} className="text-xs">
                      <Link to={`/contratos/${c.id}`} className="text-text underline-offset-2 transition hover:text-gold hover:underline">{(c.objectDescription ?? "(sem objeto)").slice(0, 60)}</Link>
                      <span className="ml-1 font-mono text-faint tnum">{eur(c.valueEur)}</span>
                    </li>
                  ))}
                </ul>)}
          </div>
          <Link to={`/explorar?${sel.type === "empresa" ? "contractor" : "authority"}=${encodeURIComponent(entityLabel(sel.label))}`}
            className="mt-3 inline-block text-xs text-muted underline-offset-2 transition hover:text-gold hover:underline">ver todos no explorador →</Link>
        </div>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="shrink-0 text-faint">{k}</span>
      <span className="truncate text-right font-mono text-text tnum">{v}</span>
    </div>
  );
}
