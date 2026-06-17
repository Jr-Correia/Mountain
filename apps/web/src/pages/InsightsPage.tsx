import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Panel, PageHead, Kpi } from "../components/system/Panel";
import { HBar, SegControl } from "../components/system/charts";
import { sevColor } from "../components/system/console-format";
import { signalsByTypeFromSummary } from "./centro/signal-vm";
import { getSignals, getCoalitions, getSignalSummary, getSignalCount } from "../api";
import { eur, num, entityLabel } from "../format";
import type { Signal, Coalition } from "../types";

const PAGE = 40;
const SEV_OPTS: [string, string][] = [["", "TODOS"], ["alto", "ALTO"], ["medio", "MÉDIO"], ["baixo", "BAIXO"]];

export function InsightsPage() {
  const navigate = useNavigate();
  const [signals, setSignals] = useState<Signal[]>([]);
  const [signalTotal, setSignalTotal] = useState(0);
  const [summary, setSummary] = useState<{ type: string; count: number; totalValue: number }[]>([]);
  const [altoCount, setAltoCount] = useState(0);
  const [coalitions, setCoalitions] = useState<Coalition[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [sevF, setSevF] = useState("");
  const [typeF, setTypeF] = useState("");
  const [page, setPage] = useState(PAGE);

  const fetchSignals = useCallback(async (offset: number, append: boolean) => {
    const rows = await getSignals({
      severity: sevF || undefined,
      type: typeF || undefined,
      limit: PAGE,
      offset,
    });
    const total = await getSignalCount({ severity: sevF || undefined, type: typeF || undefined });
    setSignalTotal(total);
    setSignals((prev) => append ? [...prev, ...rows] : rows);
    return rows.length;
  }, [sevF, typeF]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setPage(PAGE);
    Promise.all([
      getSignalSummary(),
      fetchSignals(0, false),
      getCoalitions({ limit: 20 }),
      getSignalCount({ severity: "alto" }),
    ])
      .then(([sm, , coal, alto]) => {
        if (!alive) return;
        setSummary(sm);
        setCoalitions(coal);
        setAltoCount(alto);
        setLoading(false);
      })
      .catch(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [fetchSignals]);

  const loadMore = useCallback(async () => {
    if (loadingMore || signals.length >= signalTotal) return;
    setLoadingMore(true);
    try {
      await fetchSignals(signals.length, true);
      setPage((p) => p + PAGE);
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, signals.length, signalTotal, fetchSignals]);

  const sob = useMemo(() => summary.reduce((a, s) => a + (s.totalValue || 0), 0), [summary]);
  const byType = useMemo(() => signalsByTypeFromSummary(summary), [summary]);
  const maxType = byType[0]?.count ?? 1;

  const goSignal = (s: Signal) => {
    const qs = s.contractor ? `contractor=${encodeURIComponent(entityLabel(s.contractor))}`
      : s.authority ? `authority=${encodeURIComponent(entityLabel(s.authority))}` : "";
    navigate(qs ? `/explorar?${qs}` : "/explorar");
  };

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Centro / Sinais" title="Sinais & Red Flags"
        desc="Anomalias detetadas automaticamente na contratação — pistas, não veredictos." />

      <div style={{ marginBottom: 12, padding: "10px 14px", border: "1px solid var(--line)", borderRadius: 8, fontSize: 12, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <span>Sinais, leads e descobertas numa fila unificada com scoring Maven.</span>
        <Link to="/sala" className="kbtn">Ver fila unificada na Sala →</Link>
      </div>

      <div className="kpis" style={{ marginBottom: 12 }}>
        <Kpi accent k="Total de sinais" v={loading ? "…" : num(signalTotal)} sub="janela corrente" />
        <Kpi k="Severidade alta" v={loading ? "…" : num(altoCount)} sub="ação prioritária" />
        <Kpi k="Valor sob atenção" v={loading ? "…" : eur(sob)} />
        <Kpi k="Coligações" v={loading ? "…" : num(coalitions.length)} />
      </div>

      <div className="grid col-2" style={{ marginBottom: 12 }}>
        <Panel title="Por tipo de sinal — clica para filtrar"
          right={typeF ? <span className="kbtn" onClick={() => setTypeF("")}>LIMPAR</span> : undefined}
          bodyStyle={{ padding: 12 }}>
          {byType.length === 0 ? <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{loading ? "a analisar…" : "Sem sinais."}</div>
            : byType.map((t) => (
              <div key={t.type} onClick={() => setTypeF(typeF === t.type ? "" : t.type)} style={{ cursor: "pointer", opacity: typeF && typeF !== t.type ? 0.5 : 1 }}>
                <HBar lab={t.label} val={t.count} pct={t.count / maxType} fmt={num} />
              </div>
            ))}
        </Panel>
        <Panel title={`Coligações detetadas · ${coalitions.length}`} bodyStyle={{ padding: 0 }}>
          {coalitions.length === 0 ? <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>{loading ? "a analisar…" : "Sem coligações."}</div>
            : coalitions.slice(0, 8).map((c) => (
              <div key={c.id} className="row-card" style={{ cursor: "default", alignItems: "flex-start" }}>
                <span className="chip hostile" style={{ marginTop: 2 }}>ANEL</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12 }}>{c.contractors.slice(0, 3).join(", ")}{c.contractors.length > 3 ? ` +${c.contractors.length - 3}` : ""}</div>
                  <div className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)" }}>{c.contractorCount} empresas × {c.authorityCount} entidades · {eur(c.totalValue)}</div>
                </div>
              </div>
            ))}
        </Panel>
      </div>

      <Panel title={`Registo de sinais · ${num(signalTotal)}`}
        right={<SegControl value={sevF} options={SEV_OPTS} onChange={setSevF} />}
        bodyStyle={{ padding: 0 }}>
        {loading ? <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>a analisar os dados…</div>
          : signals.length === 0 ? <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "var(--ink-3)" }}>Nenhum sinal com estes filtros.</div>
            : (<>
              <table className="dt">
                <thead><tr><th>SEV</th><th>TIPO</th><th>DESCRIÇÃO</th><th>ENTIDADE</th><th>VALOR</th><th>CONTRATOS</th></tr></thead>
                <tbody>
                  {signals.slice(0, page).map((s) => (
                    <tr key={s.id} onClick={() => goSignal(s)}>
                      <td><span className="tdot" style={{ background: sevColor(s.severity) }} /></td>
                      <td className="m" style={{ color: sevColor(s.severity) }}>{(byType.find((t) => t.type === s.type)?.label) ?? s.type}</td>
                      <td style={{ maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis" }}>{s.title}</td>
                      <td className="muted" style={{ maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis" }}>{entityLabel(s.contractor ?? s.authority ?? "") || "—"}</td>
                      <td className="m">{eur(s.totalValue)}</td>
                      <td className="m muted">{num(s.contractCount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {page < signals.length && (
                <button className="kbtn" style={{ width: "calc(100% - 20px)", margin: 10 }} onClick={() => setPage((p) => p + PAGE)}>
                  MOSTRAR MAIS ({num(signals.length - page)} CARREGADOS)
                </button>
              )}
              {signals.length < signalTotal && (
                <button className="kbtn" style={{ width: "calc(100% - 20px)", margin: 10 }} disabled={loadingMore}
                  onClick={() => void loadMore()}>
                  {loadingMore ? "A carregar…" : `CARREGAR MAIS DO SERVIDOR (${num(signalTotal - signals.length)} RESTANTES)`}
                </button>
              )}
            </>)}
      </Panel>
    </div></div>
  );
}
