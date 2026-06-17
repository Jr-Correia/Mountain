import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Panel, PageHead, Kpi } from "../components/system/Panel";
import { SegControl } from "../components/system/charts";
import { sevColor } from "../components/system/console-format";
import { getLeads, getLeadsSummary } from "../api";
import { eur, num, entityLabel } from "../format";
import type { Lead, LeadKind, LeadSummary } from "../types";

const PAGE = 50;
const KIND_OPTS: [string, string][] = [
  ["", "TODOS"],
  ["sancao", "SANÇÕES"],
  ["subsidio", "SUBSÍDIOS"],
  ["interesses", "INTERESSES"],
  ["eleito", "ELEITOS"],
  ["media", "MEDIA"],
  ["certificada", "CERTIFIC."],
  ["ted", "TED / UE"],
  ["lei", "LEI GLOBAL"],
];
const VERDICT_OPTS: [string, string][] = [
  ["", "QUALQUER"],
  ["provavel", "PROVÁVEL"],
  ["coincidencia", "COINCIDÊNCIA"],
  ["porjulgar", "POR JULGAR"],
];
const KIND_LABEL: Record<LeadKind, string> = {
  sancao: "Sanção", subsidio: "Subsídio", interesses: "Interesses", eleito: "Eleito",
  media: "Media", certificada: "Certificada", ted: "TED / UE", lei: "LEI global",
};
const KIND_CHIP: Record<LeadKind, string> = {
  sancao: "hostile", subsidio: "watch", interesses: "hostile", eleito: "hostile",
  media: "watch", certificada: "neutral", ted: "watch", lei: "neutral",
};
const VERDICT: Record<string, { label: string; chip: string }> = {
  provavel: { label: "PROVÁVEL", chip: "hostile" },
  coincidencia: { label: "COINCIDÊNCIA", chip: "neutral" },
  incerto: { label: "INCERTO", chip: "watch" },
};

export function LeadsPage() {
  const navigate = useNavigate();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [leadTotal, setLeadTotal] = useState(0);
  const [summary, setSummary] = useState<LeadSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [kindF, setKindF] = useState("");
  const [verdictF, setVerdictF] = useState("");

  const fetchPage = useCallback(async (offset: number, append: boolean) => {
    const r = await getLeads({
      kind: kindF || undefined,
      verdict: verdictF || undefined,
      limit: PAGE,
      offset,
    });
    setLeadTotal(r.total);
    setLeads((prev) => append ? [...prev, ...r.items] : r.items);
  }, [kindF, verdictF]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr(null);
    Promise.all([fetchPage(0, false), getLeadsSummary()])
      .then(([, s]) => { if (alive) { setSummary(s); setLoading(false); } })
      .catch((e) => { if (alive) { setErr(String(e?.message ?? e)); setLoading(false); } });
    return () => { alive = false; };
  }, [fetchPage]);

  const loadMore = useCallback(async () => {
    if (loadingMore || leads.length >= leadTotal) return;
    setLoadingMore(true);
    try {
      await fetchPage(leads.length, true);
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, leads.length, leadTotal, fetchPage]);

  const counts = useMemo(() => {
    const c = { sancao: 0, subsidio: 0, interesses: 0, eleito: 0, media: 0, certificada: 0, ted: 0, lei: 0 } as Record<LeadKind, number>;
    for (const s of summary) c[s.kind] = s.count;
    return c;
  }, [summary]);
  const totalReal = Object.values(counts).reduce((a, b) => a + b, 0);
  const provaveis = useMemo(() => leads.filter((l) => l.verdict === "provavel").length, [leads]);
  const realForFilter = verdictF ? leadTotal : kindF ? (counts[kindF as LeadKind] ?? 0) : totalReal;

  const goLead = (l: Lead) =>
    navigate(`/entidades/${encodeURIComponent(l.entityId)}`);

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Centro / Leads" title="Leads de Cruzamento"
        desc="Ligações entre as fontes internacionais (sanções, TED/UE, LEI) e os adjudicatários nacionais — pistas para investigação, não veredictos. Confirma sempre o contexto (país, fonte) antes de concluir." />

      <div style={{ marginBottom: 12, padding: "10px 14px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <span>Leads integrados na fila unificada da Sala com scoring e mapa geo.</span>
        <Link to="/sala" className="kbtn">Ver fila unificada na Sala →</Link>
      </div>

      <div className="kpis" style={{ marginBottom: 12 }}>
        <Kpi accent k="Total de leads" v={loading ? "…" : num(totalReal)} sub="cruzamentos detetados" />
        <Kpi k="Sanções (red flags)" v={loading ? "…" : num(counts.sancao)} sub={provaveis > 0 ? `${num(provaveis)} prováveis (juiz-IA)` : "nome ↔ lista OFAC/UE/ONU"} />
        <Kpi k="Subsídios + contrato" v={loading ? "…" : num(counts.subsidio)} sub="recebe fundos e adjudica" />
        <Kpi k="TED / UE" v={loading ? "…" : num(counts.ted)} sub="também ganha na UE" />
        <Kpi k="LEI global" v={loading ? "…" : num(counts.lei)} sub="NIF ↔ LEI (GLEIF)" />
      </div>

      <Panel title={`Registo de leads · ${num(leadTotal)}`}
        right={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <SegControl value={kindF} options={KIND_OPTS} onChange={setKindF} />
            <SegControl value={verdictF} options={VERDICT_OPTS} onChange={setVerdictF} />
          </div>
        }
        bodyStyle={{ padding: 0 }}>
        {err ? <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "var(--bad)" }}>
            Falha a carregar leads: {err}. Já correste o refresh? (<span className="mono">bun run leads:refresh</span>)
          </div>
          : loading ? <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>a cruzar as fontes…</div>
          : leads.length === 0 ? <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "var(--ink-3)" }}>Sem leads para este filtro.</div>
          : (<>
              <table className="dt">
                <thead><tr><th>SEV</th><th>TIPO</th><th>ENTIDADE NACIONAL</th><th>CRUZA COM</th><th>FONTE</th><th>EXPOSIÇÃO</th></tr></thead>
                <tbody>
                  {leads.map((l) => (
                    <tr key={l.id} onClick={() => goLead(l)} style={{ cursor: "pointer" }} title={l.reasoning ?? undefined}>
                      <td><span className="tdot" style={{ background: sevColor(l.severity) }} /></td>
                      <td><span className={`chip ${KIND_CHIP[l.kind]}`}>{KIND_LABEL[l.kind]}</span></td>
                      <td style={{ maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis" }}>{entityLabel(l.entityName)}</td>
                      <td className="muted" style={{ maxWidth: 360 }}>
                        {l.verdict && (
                          <span className={`chip ${VERDICT[l.verdict]?.chip ?? "neutral"}`} style={{ marginRight: 6 }}
                            title={l.reasoning ?? undefined}>
                            {VERDICT[l.verdict]?.label ?? l.verdict}{l.confidence != null ? ` ${Math.round(l.confidence * 100)}%` : ""}
                          </span>
                        )}
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.detail}</span>
                      </td>
                      <td className="m muted">{l.source}</td>
                      <td className="m">{l.exposure > 0 ? eur(l.exposure) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {leads.length < leadTotal && (
                <button className="kbtn" style={{ width: "calc(100% - 20px)", margin: 10 }} disabled={loadingMore}
                  onClick={() => void loadMore()}>
                  {loadingMore ? "A carregar…" : `MOSTRAR MAIS (${num(leadTotal - leads.length)} RESTANTES)`}
                </button>
              )}
              {realForFilter > leadTotal && (
                <div style={{ padding: "8px 12px", fontSize: 10.5, color: "var(--ink-3)" }}>
                  A mostrar {num(leads.length)} de {num(realForFilter)} cruzamentos deste tipo.
                </div>
              )}
            </>)}
      </Panel>
    </div></div>
  );
}
