import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { NetworkGraph } from "../components/viz/NetworkGraph";
import { Header } from "../components/Header";
import { getExploreGraph, getNetworkEgo, getEntityContracts } from "../api";
import type { ExploreGraph, ExploreNode } from "../api";
import { eur, entityLabel } from "../format";
import type { Entity, Contract } from "../types";

// Paleta por setor (sem vermelho — reservado para "sob atenção").
const SECTOR_COLOR: Record<string, string> = {
  "Saúde": "#4ec5b8", "Obras": "#d8a64a", "TI": "#7c9cff", "Energia": "#f0a35e",
  "Transportes": "#b07cff", "Educação": "#6ec5e9", "Cultura": "#e09bd0", "Alimentar": "#9ccc65",
  "Ambiente": "#66bb8a", "Serviços": "#c0a8e0", "Manutenção": "#c9a87c", "Defesa": "#8a9bb0", "Outros": "#6a7180",
};
const colorOfSector = (s: string) => SECTOR_COLOR[s] ?? "#6a7180";
const nifOf = (s: string) => s.match(/\b(\d{9})\b/)?.[1] ?? null;

type View = { nodes: ExploreNode[]; links: { source: string; target: string }[]; label: string };

export function GraphPage() {
  const [loading, setLoading] = useState(true);

  const [base, setBase] = useState<ExploreGraph>({ nodes: [], links: [], sectors: [] });
  const [stack, setStack] = useState<View[]>([]);          // histórico de drill-down
  const [sectorFilter, setSectorFilter] = useState<string | null>(null);
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);

  const [sel, setSel] = useState<ExploreNode | null>(null);
  const [entity, setEntity] = useState<Entity | null>(null);
  const [linked, setLinked] = useState<Contract[]>([]);
  const [entLoading, setEntLoading] = useState(false);

  // Carrega o grafo denso (payload leve — detalhe vem ao clicar).
  useEffect(() => { getExploreGraph().then((g) => { setBase(g); setLoading(false); }); }, []);

  // Adjacência do grafo base, para drill-down local instantâneo.
  const adjacency = useMemo(() => {
    const m = new Map<string, Set<string>>();
    const add = (a: string, b: string) => { (m.get(a) ?? m.set(a, new Set()).get(a)!).add(b); };
    for (const l of base.links) { add(l.source, l.target); add(l.target, l.source); }
    return m;
  }, [base]);
  const nodeById = useMemo(() => new Map(base.nodes.map((n) => [n.id, n])), [base]);

  // Drill-down: mostra o nó + os seus vizinhos diretos (esconde o resto). Liberta memória.
  function drillInto(node: ExploreNode) {
    const neigh = adjacency.get(node.id) ?? new Set<string>();
    const ids = new Set<string>([node.id, ...neigh]);
    const nodes = [...ids].map((id) => nodeById.get(id)).filter(Boolean) as ExploreNode[];
    if (nodes.length <= 1) { void egoInto(node.label); return; }   // poucos vizinhos no grafo → vizinhança real
    const links = base.links.filter((l) => ids.has(l.source) && ids.has(l.target));
    setStack((s) => [...s, { nodes, links, label: node.label }]);
  }

  // Vizinhança real (qualquer das 207k entidades) via /network/ego — fallback e pesquisa.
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

  // Vista atual: vizinhança (drill) ou grafo base com filtros.
  const data = useMemo(() => {
    if (current) return { nodes: current.nodes.map((n) => ({ ...n })), links: current.links.map((l) => ({ ...l })) };
    let nodes = base.nodes;
    if (flaggedOnly) nodes = nodes.filter((n) => n.flagged);
    if (sectorFilter) nodes = nodes.filter((n) => n.sector === sectorFilter);
    const ids = new Set(nodes.map((n) => n.id));
    const links = base.links.filter((l) => ids.has(l.source) && ids.has(l.target));
    return { nodes: nodes.map((n) => ({ ...n })), links: links.map((l) => ({ ...l })) };
  }, [base, current, flaggedOnly, sectorFilter]);

  // Inspetor: ao clicar, vai buscar a entidade IMPIC + contratos ligados.
  useEffect(() => {
    setEntity(null); setLinked([]);
    if (!sel) return;
    const nif = nifOf(sel.id); if (!nif) return;
    let alive = true; setEntLoading(true);
    getEntityContracts(nif)
      .then((r) => { if (alive) { setEntity(r.entity ?? null); setLinked(r.contracts ?? []); } })
      .catch(() => { if (alive) { setEntity(null); setLinked([]); } })
      .finally(() => { if (alive) setEntLoading(false); });
    return () => { alive = false; };
  }, [sel]);

  const sectorsPresent = useMemo(() => {
    const set = new Set(base.nodes.map((n) => n.sector));
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [base]);

  return (
    <div className="flex h-dvh flex-col">
      <Header right={
        <span className="font-mono text-xs tnum text-faint">
          {loading ? "…" : current ? `${current.label.replace(/^\d{9}\s*-\s*/, "").slice(0, 28)} · ${data.nodes.length} nós` : `${data.nodes.length} de ${base.nodes.length} nós`}
        </span>
      } />
      <div className="relative flex-1 overflow-hidden">

        {/* Controlo: pesquisa + navegação */}
        <div className="pointer-events-auto absolute left-3 top-3 z-20 flex items-center gap-1.5">
          <form onSubmit={(e) => { e.preventDefault(); search(query); }} className="flex items-center gap-1 rounded-full border border-line bg-ink/80 px-2 py-1 backdrop-blur">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Procurar entidade ou empresa…"
              className="w-40 bg-transparent px-1.5 py-0.5 text-xs text-text placeholder:text-faint focus:outline-none sm:w-52" />
            <button type="submit" className="rounded-full bg-gold/20 px-2 py-0.5 text-[11px] text-gold transition hover:bg-gold/30">{busy ? "…" : "focar"}</button>
          </form>
          {current && (
            <>
              <button onClick={back} className="rounded-full border border-line bg-ink/80 px-2.5 py-1 text-[11px] text-muted backdrop-blur transition hover:text-text" title="voltar um nível">← voltar</button>
              <button onClick={reset} className="rounded-full border border-line bg-ink/80 px-2.5 py-1 text-[11px] text-faint backdrop-blur transition hover:text-text" title="rede completa">✕ rede</button>
            </>
          )}
        </div>

        {/* Controlo: sob atenção (só na vista base) */}
        {!loading && !current && (
          <div className="pointer-events-auto absolute right-3 top-3 z-20 flex items-center gap-1.5">
            <button onClick={() => setFlaggedOnly((v) => !v)} className={`rounded-full border px-2.5 py-1 text-[11px] backdrop-blur transition ${flaggedOnly ? "border-flag/50 bg-flag/20 text-flag" : "border-line bg-ink/80 text-faint hover:text-text"}`}>⚠ Sob atenção</button>
          </div>
        )}

        {/* Dica de drill-down */}
        {!loading && !current && (
          <div className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full border border-line bg-ink/70 px-3 py-1.5 text-[11px] text-faint backdrop-blur">
            Clica num nó para ver só os interligados a ele
          </div>
        )}

        {loading ? (
          <div className="flex h-full items-center justify-center text-sm text-muted">A montar a rede…</div>
        ) : (
          <NetworkGraph
            data={{ nodes: data.nodes, links: data.links, sectors: base.sectors }}
            onNodeClick={(id) => {
              const n = data.nodes.find((x) => x.id === id);
              if (n) { setSel(n); drillInto(n); }
            }}
          />
        )}

        {/* Legenda de setores — clicável para filtrar (só na vista base) */}
        {!loading && (
          <div className="pointer-events-auto absolute bottom-4 left-4 z-20 max-w-[220px] rounded-lg border border-line bg-ink/75 p-3 text-xs backdrop-blur">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[10px] uppercase tracking-wider text-faint">Setor (cor)</span>
              {sectorFilter && <button onClick={() => setSectorFilter(null)} className="text-[10px] text-gold hover:underline">limpar</button>}
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {sectorsPresent.map((s) => (
                <button key={s} disabled={!!current}
                  onClick={() => setSectorFilter(sectorFilter === s ? null : s)}
                  className={`flex items-center gap-1.5 text-left transition ${current ? "opacity-50" : "hover:text-text"} ${sectorFilter && sectorFilter !== s ? "opacity-40" : ""}`}>
                  <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: colorOfSector(s) }} />
                  <span className={sectorFilter === s ? "text-text" : "text-muted"}>{s}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Inspetor — detalhe do nó selecionado */}
        {sel && (
          <div className="absolute right-4 top-16 z-20 max-h-[calc(100dvh-130px)] w-80 overflow-y-auto rounded-xl border border-line bg-surface/95 p-4 backdrop-blur rise">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted">
                <span className="h-2 w-2 rounded-full" style={{ background: colorOfSector(sel.sector) }} />
                {sel.sector}{sel.flagged ? " · ⚠" : ""}
              </span>
              <button onClick={() => setSel(null)} className="text-faint transition hover:text-text">✕</button>
            </div>
            <h3 className="font-display text-base font-semibold leading-tight text-text">{entityLabel(sel.label)}</h3>
            <div className="mt-1 text-[11px] text-faint">{sel.type === "empresa" ? "Empresa" : "Entidade pública"} · {eur(sel.value)} · {sel.count} contrato(s)</div>

            {entity && (
              <div className="mt-3 rounded-lg border border-line bg-ink-2/60 p-3">
                <div className="mb-1.5 text-[10px] uppercase tracking-wider text-faint">Registo IMPIC</div>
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
              <div className="mb-1.5 text-[10px] uppercase tracking-wider text-faint">Contratos ligados {linked.length > 0 && `(${linked.length})`}</div>
              {entLoading ? <p className="text-xs text-muted">a ligar…</p>
                : linked.length === 0 ? <p className="text-xs text-faint">Sem contratos no dataset{nifOf(sel.id) ? "" : " (sem NIF)"}.</p>
                : (
                  <ul className="space-y-1.5">
                    {linked.slice(0, 6).map((c) => (
                      <li key={c.id} className="text-xs">
                        <Link to={`/contratos/${c.id}`} className="text-text underline-offset-2 transition hover:text-gold hover:underline">{(c.objectDescription ?? "(sem objeto)").slice(0, 60)}</Link>
                        <span className="ml-1 font-mono text-faint tnum">{eur(c.valueEur)}</span>
                      </li>
                    ))}
                  </ul>
                )}
            </div>
            <Link to={`/explorar?${sel.type === "empresa" ? "contractor" : "authority"}=${encodeURIComponent(entityLabel(sel.label))}`}
              className="mt-3 inline-block text-xs text-muted underline-offset-2 transition hover:text-gold hover:underline">ver todos no explorador →</Link>
          </div>
        )}
      </div>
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
