import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Header } from "../components/Header";
import { Module } from "../components/system/Module";
import { MetricReadout } from "../components/system/MetricReadout";
import { SignalPill } from "../components/system/SignalPill";
import { StatusLED } from "../components/system/StatusLED";
import { NetworkGraph } from "../components/viz/NetworkGraph";
import { buildKpis, topSignals } from "../components/viz/kpis";
import { getIngestStatus, getSignals, getSignalSummary, getExploreGraph } from "../api";
import type { ExploreGraph } from "../api";
import type { IngestStatus, Signal } from "../types";
import { eur, num } from "../format";

const nifOf = (s: string) => s.match(/\b(\d{9})\b/)?.[1] ?? null;

export function CommandCenterPage() {
  const navigate = useNavigate();
  const [ingest, setIngest] = useState<IngestStatus | null>(null);
  const [signals, setSignals] = useState<Signal[]>([]);
  const [summary, setSummary] = useState<{ type: string; count: number; totalValue: number }[]>([]);
  const [graph, setGraph] = useState<ExploreGraph>({ nodes: [], links: [], sectors: [] });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    Promise.all([getIngestStatus(), getSignals(), getSignalSummary(), getExploreGraph()])
      .then(([i, s, sm, g]) => { if (!alive) return; setIngest(i); setSignals(s); setSummary(sm); setGraph(g); setLoading(false); })
      .catch(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const kpis = ingest ? buildKpis(ingest, signals, summary) : [];
  const alerts = topSignals(signals, 12);

  return (
    <div className="flex h-dvh flex-col">
      <Header right={<span className="font-mono text-xs tnum text-faint">{loading ? "…" : `${num(graph.nodes.length)} nós · ${num(signals.length)} sinais`}</span>} />
      <div className="grid flex-1 grid-cols-1 gap-3 overflow-hidden p-3 lg:grid-cols-[1fr_340px] lg:grid-rows-[auto_1fr_auto]">

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-2">
          {kpis.map((k) => (
            <div key={k.label} className="rounded-lg border border-line bg-surface/40 p-4">
              <MetricReadout label={k.label} value={k.value} hint={k.hint} />
            </div>
          ))}
        </div>

        <Module title="Rede de contratação" className="min-h-[360px] lg:col-start-1 lg:row-start-2">
          <div className="h-[58vh] lg:h-[calc(100%-1rem)]">
            {loading
              ? <div className="grid h-full place-items-center text-sm text-muted">a montar a rede…</div>
              : <NetworkGraph data={graph} onNodeClick={(id) => { const nif = nifOf(id); navigate(nif ? `/entidades/${nif}` : "/explorar"); }} />}
          </div>
        </Module>

        <Module title="Alertas de risco" className="overflow-hidden lg:col-start-2 lg:row-start-2">
          <ul className="flex max-h-[58vh] flex-col gap-2 overflow-auto pr-1 lg:max-h-full">
            {alerts.map((s) => {
              const q = s.contractor ? `contractor=${encodeURIComponent(s.contractor)}` : s.authority ? `authority=${encodeURIComponent(s.authority)}` : "";
              return (
                <li key={s.id}>
                  <Link to={`/explorar?${q}`} className="block rounded-md border border-line-soft bg-surface/40 p-2 transition hover:border-gold/40">
                    <div className="flex items-center justify-between gap-2">
                      <SignalPill severity={s.severity} label={s.type} />
                      <span className="font-mono text-[11px] tnum text-faint">{eur(s.totalValue)}</span>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted">{s.title}</p>
                  </Link>
                </li>
              );
            })}
            {!loading && alerts.length === 0 && <li className="text-xs text-faint">Sem sinais.</li>}
          </ul>
        </Module>

        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-line bg-surface/30 px-4 py-2 lg:col-span-2 lg:row-start-3">
          <StatusLED state="ok" label="API" />
          <StatusLED state="ok" label="Cache" />
          {ingest && <span className="font-mono text-[11px] text-muted">{num(ingest.coverage.total)} contratos · {num(ingest.entities.total)} entidades</span>}
          <span className="ml-auto font-mono text-[10px] uppercase tracking-widest text-faint">Cobertura completa em breve</span>
        </div>
      </div>
    </div>
  );
}
