import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { Panel, PageHead, Kpi } from "../components/system/Panel";
import { SevChip } from "../components/system/rows";
import { Timeline } from "../components/system/Timeline";
import { NetworkGraph } from "../components/viz/NetworkGraph";
import { egoToExploreGraph, bucketByYear, type EgoExploreGraph } from "../components/viz/ego";
import { getEntityContracts, getEntitySignals, getNetworkEgo, getEntityLeads } from "../api";
import { eur, num, dateLabel, entityLabel, signalTypeLabel } from "../format";
import type { Entity, Contract, Signal, Lead, LeadKind, YearBucket } from "../types";
import { useInfiniteScroll } from "../hooks/useInfiniteScroll";

const CONTRACT_PAGE = 40;

function mapContract(c: Record<string, unknown>): Contract {
  const v = (c.valueEur ?? c.value_eur) as number | null | undefined;
  return {
    ...c,
    publicationDate: (c.publicationDate ?? c.publication_date ?? null) as string | null,
    objectDescription: (c.objectDescription ?? c.object_description ?? null) as string | null,
    valueEur: v == null ? null : Number(v),
  } as Contract;
}

const LEAD_KIND_LABEL: Record<LeadKind, string> = {
  sancao: "SANÇÃO", subsidio: "SUBSÍDIO", interesses: "INTERESSES", eleito: "ELEITO",
  media: "MEDIA", certificada: "CERTIFICADA", ted: "TED / UE", lei: "LEI",
};
const LEAD_KIND_CHIP: Record<LeadKind, string> = {
  sancao: "hostile", subsidio: "watch", interesses: "hostile", eleito: "hostile",
  media: "watch", certificada: "neutral", ted: "watch", lei: "neutral",
};
const LEAD_VERDICT: Record<string, { label: string; chip: string }> = {
  provavel: { label: "PROVÁVEL", chip: "hostile" },
  coincidencia: { label: "COINCIDÊNCIA", chip: "neutral" },
  incerto: { label: "INCERTO", chip: "watch" },
};

const nifOf = (s: string) => String(s).match(/\b(\d{9})\b/)?.[1] ?? null;
const sevOf = (s: string): "alto" | "medio" | "baixo" => (s === "alto" || s === "medio" ? s : "baixo");

export function EntityDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [entity, setEntity] = useState<Entity | null>(null);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [contractTotal, setContractTotal] = useState(0);
  const [buckets, setBuckets] = useState<YearBucket[]>([]);
  const [signals, setSignals] = useState<Signal[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [ego, setEgo] = useState<EgoExploreGraph | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [yearFilter, setYearFilter] = useState<number | null>(null);
  const contractsRef = useRef<HTMLDivElement>(null);

  const loadContracts = useCallback(async (entityId: string, offset: number, year: number | null, append: boolean) => {
    const r = await getEntityContracts(entityId, {
      limit: CONTRACT_PAGE,
      offset,
      year: year ?? undefined,
    });
    if (!r?.entity) throw new Error("not found");
    const rows = (r.contracts ?? []).map((c) => mapContract(c as Record<string, unknown>));
    setEntity(r.entity);
    setContractTotal(r.total ?? rows.length);
    setContracts((prev) => append ? [...prev, ...rows] : rows);
    if (!append && r.buckets?.length) setBuckets(r.buckets);
    return rows.length;
  }, []);

  useEffect(() => { setYearFilter(null); }, [id]);

  useEffect(() => {
    if (!id) return;
    setLoading(true); setNotFound(false); setEgo(null); setLeads([]);
    setContracts([]); setBuckets([]); setContractTotal(0);
    getEntityLeads(id).then(setLeads).catch(() => {});
    loadContracts(id, 0, yearFilter, false)
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
    getEntitySignals(id).then(setSignals).catch(() => {});
  }, [id, yearFilter, loadContracts]);

  const hasMoreContracts = contracts.length < contractTotal;

  const loadMoreContracts = useCallback(() => {
    if (!id || loadingMore || !hasMoreContracts) return;
    setLoadingMore(true);
    loadContracts(id, contracts.length, yearFilter, true)
      .catch(() => {})
      .finally(() => setLoadingMore(false));
  }, [id, loadingMore, hasMoreContracts, contracts.length, yearFilter, loadContracts]);

  useInfiniteScroll(contractsRef, loadMoreContracts, hasMoreContracts && !loading);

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

  const timelineBuckets = useMemo(
    () => (buckets.length ? buckets : bucketByYear(contracts)),
    [buckets, contracts],
  );

  if (notFound) {
    return (
      <div className="work"><div className="work-pad">
        <PageHead crumb={<Link to="/entidades" style={{ cursor: "pointer" }}>Investigar / Entidades ›</Link>} title="Entidade não encontrada" />
        <Panel title="Sem dados" dot={false} bodyStyle={{ padding: 24 }}>
          <p style={{ fontSize: 13, color: "var(--ink-3)" }}>Não foi possível abrir esta entidade. <Link to="/entidades" className="text-gold">← voltar às entidades</Link></p>
        </Panel>
      </div></div>
    );
  }

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb={<Link to="/entidades" style={{ cursor: "pointer" }}>Investigar / Entidades ›</Link>}
        title={entity ? entityLabel(entity.name) : "…"}
        desc={entity ? `${entity.nif ? `NIF ${entity.nif} · ` : ""}${entity.asAuthorityValue > entity.asContractorValue ? "Adjudicante" : "Adjudicatário"}` : undefined}
        right={entity ? <span className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{num(entity.numContracts)} contratos · {num(signals.length)} sinais</span> : undefined} />

      <div className="kpis" style={{ marginBottom: 12 }}>
        <Kpi accent k="Contratos" v={entity ? num(entity.numContracts) : "…"} />
        <Kpi k="Contrapartes" v={ego ? num(Math.max(0, ego.nodes.length - 1)) : "…"} sub="vizinhança" />
        <Kpi k="€ adjudicatário" v={entity?.asContractorValue ? eur(entity.asContractorValue) : "—"} />
        <Kpi k="€ adjudicante" v={entity?.asAuthorityValue ? eur(entity.asAuthorityValue) : "—"} />
      </div>

      {leads.length > 0 && (
        <Panel title={`Leads de cruzamento internacional · ${leads.length}`} bodyStyle={{ padding: 0 }} style={{ marginBottom: 12 }}>
          <table className="dt">
            <thead><tr><th>TIPO</th><th>JUÍZO IA</th><th>CRUZA COM</th><th>FONTE</th></tr></thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id} title={l.reasoning ?? undefined} style={{ opacity: l.verdict === "coincidencia" ? 0.5 : 1 }}>
                  <td><span className={`chip ${LEAD_KIND_CHIP[l.kind]}`}>{LEAD_KIND_LABEL[l.kind]}</span></td>
                  <td>{l.verdict
                    ? <span className={`chip ${LEAD_VERDICT[l.verdict]?.chip ?? "neutral"}`}>{LEAD_VERDICT[l.verdict]?.label ?? l.verdict}{l.confidence != null ? ` ${Math.round(l.confidence * 100)}%` : ""}</span>
                    : <span className="muted" style={{ fontSize: 10 }}>—</span>}</td>
                  <td className="muted" style={{ maxWidth: 440, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.detail}</td>
                  <td className="m muted">{l.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mono" style={{ fontSize: 9.5, color: "var(--ink-4)", padding: "6px 10px" }}>Cruzamentos com listas internacionais (sanções/TED/LEI) — pistas, não veredictos; confirma o contexto.</p>
        </Panel>
      )}

      <div className="grid col-23" style={{ marginBottom: 12 }}>
        <Panel title={`Sinais de risco · ${signals.length}`} bodyStyle={{ padding: 12 }}>
          {signalGroups.length === 0 ? <p style={{ fontSize: 12, color: "var(--ink-3)" }}>Sem sinais nesta entidade.</p>
            : (<div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {signalGroups.map((g) => (
                <div key={g.type} style={{ border: "1px solid var(--line-soft)", padding: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}><SevChip sev={sevOf(g.severity)} /><span style={{ fontSize: 12 }}>{signalTypeLabel[g.type] ?? g.type}</span></span>
                    <span className="mono" style={{ fontSize: 10, color: "var(--ink-3)" }}>{g.count}×</span>
                  </div>
                  <p style={{ marginTop: 4, fontSize: 11, lineHeight: 1.4, color: "var(--ink-3)" }}>{g.sample}</p>
                </div>
              ))}
              <p className="mono" style={{ fontSize: 9.5, color: "var(--ink-4)" }}>Pistas geradas por regras — não são veredictos.</p>
            </div>)}
        </Panel>
        <Panel title="Rede de ligações" style={{ minHeight: 340 }} bodyStyle={{ padding: 0 }}>
          <div style={{ position: "relative", height: "58vh" }}>
            {loading ? <div style={{ display: "grid", placeItems: "center", height: "100%", fontSize: 13, color: "var(--ink-3)" }}>a carregar…</div>
              : ego && ego.nodes.length > 1
                ? <NetworkGraph data={ego as any} colorBy="type" onNodeClick={(nid) => { const nif = nifOf(nid); if (nif && nif !== entity?.nif) navigate(`/entidades/${nif}`); }} />
                : <div style={{ display: "grid", placeItems: "center", height: "100%", padding: 16, textAlign: "center", fontSize: 12, color: "var(--ink-4)" }}>Sem vizinhança suficiente no dataset para desenhar a rede.</div>}
          </div>
        </Panel>
      </div>

      <div className="grid col-32">
        <Panel title={`Contratos${yearFilter ? ` · ${yearFilter}` : ""} · ${contractTotal.toLocaleString("pt-PT")}`} bodyStyle={{ padding: 0 }}
          right={yearFilter ? <span className="kbtn" onClick={() => setYearFilter(null)}>LIMPAR</span> : undefined}>
          {contracts.length === 0 && !loading ? <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>Sem contratos.</div>
            : (
              <div ref={contractsRef} style={{ maxHeight: "52vh", overflow: "auto" }}>
                <table className="dt">
                  <thead><tr><th>OBJETO</th><th>DATA</th><th style={{ textAlign: "right" }}>VALOR</th></tr></thead>
                  <tbody>
                    {contracts.map((c) => (
                      <tr key={c.id} onClick={() => navigate(`/contratos/${c.id}`)}>
                        <td style={{ maxWidth: 420, overflow: "hidden", textOverflow: "ellipsis" }}>{(c.objectDescription ?? "(sem objeto)").slice(0, 80)}</td>
                        <td className="muted">{dateLabel(c.publicationDate)}</td>
                        <td className="m" style={{ textAlign: "right" }}>{eur(c.valueEur)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {hasMoreContracts && <div data-infinite-sentinel className="h-1" />}
                {loadingMore && <div style={{ padding: 10, fontSize: 11, color: "var(--ink-3)", textAlign: "center" }}>A carregar mais…</div>}
              </div>
            )}
        </Panel>
        <Panel title={`Cronologia${yearFilter ? ` · ${yearFilter}` : ""}`} bodyStyle={{ padding: 12 }}>
          <div style={{ height: 180 }}>
            <Timeline buckets={timelineBuckets} onSelectYear={(y) => setYearFilter((cur) => (cur === y ? null : y))} />
          </div>
        </Panel>
      </div>
    </div></div>
  );
}
