import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Panel, PageHead, Kpi } from "../components/system/Panel";
import { HBar } from "../components/system/charts";
import { SignalRow } from "../components/system/rows";
import { NetworkGraph } from "../components/viz/NetworkGraph";
import { buildKpis } from "../components/viz/kpis";
import { signalToRow, signalsByTypeFromSummary } from "./centro/signal-vm";
import { getIngestStatus, getSignalSummary, getExploreGraph } from "../api";
import type { ExploreGraph } from "../api";
import type { IngestStatus, Signal } from "../types";
import { num } from "../format";

const nifOf = (s: string) => s.match(/\b(\d{9})\b/)?.[1] ?? null;
const runColor = (s: string) => (s === "ok" ? "var(--good)" : s === "error" ? "var(--hostile)" : "var(--watch)");

export function CommandCenterPage() {
  const navigate = useNavigate();
  const [ingest, setIngest] = useState<IngestStatus | null>(null);
  const [signals, setSignals] = useState<Signal[]>([]);
  const [summary, setSummary] = useState<{ type: string; count: number; totalValue: number }[]>([]);
  const [graph, setGraph] = useState<ExploreGraph>({ nodes: [], links: [], sectors: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    // Só os top-7 de severidade alta (filtrados+limitados no servidor) — a
    // distribuição por tipo e a contagem total vêm do /signals/summary, por isso
    // o Centro NÃO precisa de carregar os milhares de sinais todos.
    Promise.all([
      getIngestStatus(),
      fetch("/api/signals?severity=alto&limit=7").then((r) => r.json() as Promise<Signal[]>),
      getSignalSummary(),
      getExploreGraph(),
    ])
      .then(([i, s, sm, g]) => { if (!alive) return; setIngest(i); setSignals(s); setSummary(sm); setGraph(g); setLoading(false); })
      .catch(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const kpis = ingest ? buildKpis(ingest, summary) : [];
  const altos = signals; // já vem filtrado (severidade alta) e limitado (7) do servidor
  const byType = signalsByTypeFromSummary(summary);
  const maxType = byType[0]?.count ?? 1;
  const goExplore = (qs?: string) => navigate(qs ? `/explorar?${qs}` : "/explorar");

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Centro / Comando" title="Centro de Comando"
        desc="Estado da plataforma de relance — sinais ativos, rede e cobertura."
        right={<><span className="led" style={{ width: 7, height: 7 }} /><span className="mono" style={{ fontSize: 10, color: "var(--ink-2)", letterSpacing: "0.1em" }}>FUSÃO ATIVA</span></>} />

      <div className="kpis" style={{ marginBottom: 12 }}>
        {kpis.map((k, i) => <Kpi key={k.label} accent={i === 0} k={k.label} v={k.value} sub={k.hint} />)}
      </div>

      <div className="grid col-32" style={{ marginBottom: 12 }}>
        <Panel title="Sinais de severidade alta" right={<span className="kbtn" onClick={() => navigate("/sinais")}>VER TODOS</span>} bodyStyle={{ padding: 0 }}>
          {altos.map((s) => <SignalRow key={s.id} s={signalToRow(s)} onEntity={goExplore} />)}
          {!loading && altos.length === 0 && <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>Sem sinais de severidade alta.</div>}
          {loading && <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>a analisar…</div>}
        </Panel>
        <Panel title="Distribuição por tipo de sinal" bodyStyle={{ padding: 12 }}>
          {byType.length === 0
            ? <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{loading ? "a analisar…" : "Sem sinais."}</div>
            : byType.map((t) => <HBar key={t.type} lab={t.label} val={t.count} pct={t.count / maxType} fmt={num} />)}
        </Panel>
      </div>

      <div className="grid col-23">
        <Panel title="Rede de contratação" style={{ minHeight: 360 }} bodyStyle={{ padding: 0 }}>
          <div style={{ position: "relative", height: "58vh" }}>
            {loading
              ? <div style={{ display: "grid", placeItems: "center", height: "100%", fontSize: 13, color: "var(--ink-3)" }}>a montar a rede…</div>
              : <NetworkGraph data={graph} onNodeClick={(id) => { const nif = nifOf(id); navigate(nif ? `/entidades/${nif}` : "/explorar"); }} />}
          </div>
        </Panel>
        <Panel title="Ingestões recentes" bodyStyle={{ padding: 0 }}>
          {(ingest?.runs ?? []).slice(0, 8).map((r) => (
            <div key={r.id} className="row-card" style={{ cursor: "default" }}>
              <span className="tdot" style={{ background: runColor(r.status), width: 7, height: 7 }} />
              <span style={{ flex: 1, fontSize: 11, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.source}</span>
              <span className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)" }}>{num(r.records_upserted)}</span>
            </div>
          ))}
          {!loading && !(ingest?.runs?.length) && <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>Sem ingestões registadas.</div>}
        </Panel>
      </div>
    </div></div>
  );
}
