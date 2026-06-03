import { useEffect, useMemo, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { Header } from "../components/Header";
import { Module } from "../components/system/Module";
import { MetricReadout } from "../components/system/MetricReadout";
import { SignalPill, type Severity } from "../components/system/SignalPill";
import { DataTable, type Column } from "../components/system/DataTable";
import { Timeline } from "../components/system/Timeline";
import { NetworkGraph } from "../components/viz/NetworkGraph";
import { egoToExploreGraph, bucketByYear, type EgoExploreGraph } from "../components/viz/ego";
import { getEntityContracts, getEntitySignals, getNetworkEgo } from "../api";
import { eur, num, dateLabel, entityLabel, signalTypeLabel } from "../format";
import type { Entity, Contract, Signal } from "../types";

const nifOf = (s: string) => String(s).match(/\b(\d{9})\b/)?.[1] ?? null;
const sevOf = (s: string): Severity => (s === "alto" || s === "medio" || s === "baixo" ? s : "baixo");

/**
 * Workspace de Investigação (cockpit): dossier da entidade + rede de ligações
 * (ego-network em G6) + cronologia dos contratos + evidências. Tudo a partir de
 * /entidades/:id/contracts, /signals e /network/ego — sem endpoints novos.
 */
export function EntityDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [entity, setEntity] = useState<Entity | null>(null);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [signals, setSignals] = useState<Signal[]>([]);
  const [ego, setEgo] = useState<EgoExploreGraph | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [yearFilter, setYearFilter] = useState<number | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true); setNotFound(false); setEgo(null); setYearFilter(null);
    getEntityContracts(id)
      .then((r) => {
        if (!r || (r as any).error || !r.entity) { setNotFound(true); return; }
        setEntity(r.entity);
        // /entities/:id/contracts devolve snake_case → normaliza p/ os campos usados
        setContracts((r.contracts ?? []).map((c: any) => {
          const v = c.valueEur ?? c.value_eur;
          return {
            ...c,
            publicationDate: c.publicationDate ?? c.publication_date ?? null,
            objectDescription: c.objectDescription ?? c.object_description ?? null,
            valueEur: v == null ? null : Number(v), // value_eur chega como string decimal
          };
        }));
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
    getEntitySignals(id).then(setSignals).catch(() => {});
  }, [id]);

  // ego-network real (vizinhança) — só depois de conhecer a entidade
  useEffect(() => {
    if (!entity) return;
    let alive = true;
    getNetworkEgo(entity.name, 1)
      .then((g) => {
        if (!alive || !g?.nodes?.length) return;
        const centerId = (entity.nif && g.nodes.find((n) => String(n.id).includes(entity.nif!))?.id) || g.nodes[0]?.id || "";
        setEgo(egoToExploreGraph({ center: centerId, nodes: g.nodes as any, links: g.links as any }, centerId));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [entity]);

  // sinais agrupados por tipo (dossier)
  const signalGroups = useMemo(() => {
    const m = new Map<string, { type: string; count: number; maxScore: number; severity: string; sample: string }>();
    for (const s of signals) {
      const g = m.get(s.type) ?? { type: s.type, count: 0, maxScore: 0, severity: s.severity, sample: s.description };
      g.count++;
      if (s.score > g.maxScore) { g.maxScore = s.score; g.severity = s.severity; g.sample = s.description; }
      m.set(s.type, g);
    }
    return [...m.values()].sort((a, b) => b.maxScore - a.maxScore);
  }, [signals]);

  const buckets = useMemo(() => bucketByYear(contracts), [contracts]);
  const shownContracts = useMemo(
    () => (yearFilter == null ? contracts : contracts.filter((c) => c.publicationDate && new Date(c.publicationDate).getFullYear() === yearFilter)),
    [contracts, yearFilter],
  );

  const cols: Column<Contract>[] = [
    { key: "objectDescription", label: "Objeto", render: (c) => (
      <Link to={`/contratos/${c.id}`} className="text-text underline-offset-2 transition hover:text-gold hover:underline">
        {(c.objectDescription ?? "(sem objeto)").slice(0, 52)}
      </Link>
    ) },
    { key: "publicationDate", label: "Data", render: (c) => <span className="text-faint">{dateLabel(c.publicationDate)}</span> },
    { key: "valueEur", label: "Valor", align: "right", render: (c) => eur(c.valueEur) },
  ];

  if (notFound) {
    return (
      <div className="flex h-dvh flex-col">
        <Header />
        <div className="grid flex-1 place-items-center px-6 text-center">
          <div>
            <p className="text-muted">Entidade não encontrada.</p>
            <Link to="/entidades" className="mt-3 inline-block text-sm text-gold underline-offset-2 hover:underline">← voltar às entidades</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col">
      <Header right={entity ? <span className="font-mono text-xs tnum text-faint">{num(entity.numContracts)} contratos · {num(signals.length)} sinais</span> : undefined} />
      <div className="grid flex-1 grid-cols-1 gap-3 overflow-auto p-3 lg:grid-cols-[320px_1fr_340px] lg:grid-rows-[1fr_190px] lg:overflow-hidden">

        {/* DOSSIER (esquerda) */}
        <div className="flex flex-col gap-3 overflow-auto lg:row-span-2">
          <Module title="Dossier">
            <Link to="/entidades" className="text-[11px] text-faint transition hover:text-gold">← entidades</Link>
            <h1 className="mt-1 font-display text-xl font-semibold leading-tight text-text">{entity ? entityLabel(entity.name) : "…"}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {entity?.nif && <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 font-mono text-[10px] text-muted">NIF {entity.nif}</span>}
              {entity && (entity.asAuthorityValue > entity.asContractorValue
                ? <span className="rounded-full border border-teal/30 bg-teal/10 px-2 py-0.5 text-[10px] text-teal">Adjudicante</span>
                : <span className="rounded-full border border-gold/40 bg-gold-soft px-2 py-0.5 text-[10px] text-gold">Adjudicatário</span>)}
            </div>
            {entity && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                <MetricReadout label="Contratos" value={num(entity.numContracts)} />
                <MetricReadout label="Contrapartes" value={num(ego ? Math.max(0, ego.nodes.length - 1) : 0)} />
                <MetricReadout label="€ adjudicatário" value={entity.asContractorValue ? eur(entity.asContractorValue) : "—"} />
                <MetricReadout label="€ adjudicante" value={entity.asAuthorityValue ? eur(entity.asAuthorityValue) : "—"} />
              </div>
            )}
          </Module>

          <Module title={`Sinais de risco (${signals.length})`} className="flex-1">
            {signalGroups.length === 0 ? (
              <p className="text-xs text-faint">Sem sinais nesta entidade.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {signalGroups.map((g) => (
                  <div key={g.type} className="rounded-md border border-line-soft bg-surface/40 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <SignalPill severity={sevOf(g.severity)} label={signalTypeLabel[g.type] ?? g.type} />
                      <span className="font-mono text-[10px] tnum text-faint">{g.count}×</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-muted">{g.sample}</p>
                  </div>
                ))}
                <p className="text-[10px] text-faint">Pistas geradas por regras — não são veredictos.</p>
              </div>
            )}
          </Module>
        </div>

        {/* REDE DE LIGAÇÕES (centro, topo) */}
        <Module title="Rede de ligações" className="min-h-[320px] lg:col-start-2 lg:row-start-1">
          <div className="h-[55vh] lg:h-[58vh]">
            {loading ? (
              <div className="grid h-full place-items-center text-sm text-muted">a carregar…</div>
            ) : ego && ego.nodes.length > 1 ? (
              <NetworkGraph
                data={ego as any}
                colorBy="type"
                onNodeClick={(nid) => { const nif = nifOf(nid); if (nif && nif !== entity?.nif) navigate(`/entidades/${nif}`); }}
              />
            ) : (
              <div className="grid h-full place-items-center px-4 text-center text-xs text-faint">Sem vizinhança suficiente no dataset para desenhar a rede.</div>
            )}
          </div>
        </Module>

        {/* CRONOLOGIA (centro, fundo) */}
        <Module title={`Cronologia${yearFilter ? ` · ${yearFilter}` : ""}`} className="lg:col-start-2 lg:row-start-2"
          actions={yearFilter ? <button onClick={() => setYearFilter(null)} className="text-[10px] text-gold hover:underline">limpar</button> : undefined}>
          <div className="h-[120px]">
            <Timeline buckets={buckets} onSelectYear={(y) => setYearFilter((cur) => (cur === y ? null : y))} />
          </div>
        </Module>

        {/* EVIDÊNCIAS (direita) */}
        <Module title={`Contratos${yearFilter ? ` · ${yearFilter}` : ""} (${shownContracts.length})`} className="overflow-hidden lg:col-start-3 lg:row-span-2 lg:row-start-1">
          <div className="max-h-[60vh] overflow-auto lg:max-h-full">
            {shownContracts.length === 0 ? <p className="text-xs text-faint">Sem contratos.</p> : <DataTable columns={cols} rows={shownContracts} keyField="id" />}
          </div>
        </Module>
      </div>
    </div>
  );
}
