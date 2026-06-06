import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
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
  const [summary, setSummary] = useState<LeadSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [kindF, setKindF] = useState("");
  const [verdictF, setVerdictF] = useState("");
  const [page, setPage] = useState(PAGE);

  useEffect(() => {
    let alive = true;
    Promise.all([getLeads(), getLeadsSummary()])
      .then(([l, s]) => { if (alive) { setLeads(l); setSummary(s); setLoading(false); } })
      .catch((e) => { if (alive) { setErr(String(e?.message ?? e)); setLoading(false); } });
    return () => { alive = false; };
  }, []);
  useEffect(() => { setPage(PAGE); }, [kindF, verdictF]);

  // Totais REAIS por tipo (do summary, contado nas MVs), não o que está carregado.
  const counts = useMemo(() => {
    const c = { sancao: 0, subsidio: 0, interesses: 0, eleito: 0, media: 0, certificada: 0, ted: 0, lei: 0 } as Record<LeadKind, number>;
    for (const s of summary) c[s.kind] = s.count;
    return c;
  }, [summary]);
  const totalReal = Object.values(counts).reduce((a, b) => a + b, 0);
  // Sanções julgadas "prováveis" pelo juiz-IA (red flags reais após triagem).
  const provaveis = useMemo(() => leads.filter((l) => l.verdict === "provavel").length, [leads]);
  const filtered = useMemo(
    () => leads.filter((l) =>
      (!kindF || l.kind === kindF) &&
      (!verdictF || (verdictF === "porjulgar" ? !l.verdict : l.verdict === verdictF)),
    ),
    [leads, kindF, verdictF],
  );
  // Total real do filtro atual (do summary) vs. o que está carregado (top-N por tipo).
  // Com filtro de veredicto não há total real por veredicto (o summary é por tipo),
  // por isso usa-se o carregado (suprime a nota de truncagem).
  const realForFilter = verdictF ? filtered.length : kindF ? (counts[kindF as LeadKind] ?? 0) : totalReal;

  const goLead = (l: Lead) =>
    navigate(`/entidades/${encodeURIComponent(l.entityId)}`);

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Centro / Leads" title="Leads de Cruzamento"
        desc="Ligações entre as fontes internacionais (sanções, TED/UE, LEI) e os adjudicatários nacionais — pistas para investigação, não veredictos. Confirma sempre o contexto (país, fonte) antes de concluir." />

      <div className="kpis" style={{ marginBottom: 12 }}>
        <Kpi accent k="Total de leads" v={loading ? "…" : num(totalReal)} sub="cruzamentos detetados" />
        <Kpi k="Sanções (red flags)" v={loading ? "…" : num(counts.sancao)} sub={provaveis > 0 ? `${num(provaveis)} prováveis (juiz-IA)` : "nome ↔ lista OFAC/UE/ONU"} />
        <Kpi k="Subsídios + contrato" v={loading ? "…" : num(counts.subsidio)} sub="recebe fundos e adjudica" />
        <Kpi k="TED / UE" v={loading ? "…" : num(counts.ted)} sub="também ganha na UE" />
        <Kpi k="LEI global" v={loading ? "…" : num(counts.lei)} sub="NIF ↔ LEI (GLEIF)" />
      </div>

      <Panel title={`Registo de leads · ${num(filtered.length)}`}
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
          : filtered.length === 0 ? <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "var(--ink-3)" }}>Sem leads para este filtro.</div>
          : (<>
              <table className="dt">
                <thead><tr><th>SEV</th><th>TIPO</th><th>ENTIDADE NACIONAL</th><th>CRUZA COM</th><th>FONTE</th><th>EXPOSIÇÃO</th></tr></thead>
                <tbody>
                  {filtered.slice(0, page).map((l) => (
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
              {page < filtered.length && (
                <button className="kbtn" style={{ width: "calc(100% - 20px)", margin: 10 }} onClick={() => setPage((p) => p + PAGE)}>
                  MOSTRAR MAIS ({num(filtered.length - page)} RESTANTES)
                </button>
              )}
              {realForFilter > filtered.length && (
                <div style={{ padding: "8px 12px", fontSize: 10.5, color: "var(--ink-3)" }}>
                  A mostrar os {num(filtered.length)} mais relevantes de {num(realForFilter)} cruzamentos deste tipo.
                </div>
              )}
            </>)}
      </Panel>
    </div></div>
  );
}
