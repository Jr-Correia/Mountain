import { useEffect, useState } from "react";
import { Header } from "../components/Header";
import { SignalCard } from "../components/SignalCard";
import { getSignals } from "../api";
import { eur } from "../format";
import type { Signal } from "../types";

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-surface/70 p-4">
      <div className="text-[11px] uppercase tracking-wider text-faint">{label}</div>
      <div className={`mt-2 font-mono text-2xl font-medium tnum ${accent ? "text-flag" : "text-gold"}`}>{value}</div>
    </div>
  );
}

export function InsightsPage() {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { getSignals().then((s) => { setSignals(s); setLoading(false); }); }, []);

  const alto = signals.filter((s) => s.severity === "alto").length;
  const sob = signals.reduce((a, s) => a + (s.totalValue || 0), 0);

  return (
    <div className="min-h-screen">
      <Header right={<span className="font-mono text-xs tnum">{loading ? "…" : `${signals.length} sinais`}</span>} />
      <div className="mx-auto max-w-4xl px-6 py-8 lg:px-8">
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">Sinais automáticos</h1>
          <p className="mt-1 text-sm text-muted">
            O que merece atenção — <span className="text-gold">pistas, não veredictos</span>. Gerado automaticamente a partir dos dados.
          </p>
        </div>
        <div className="mt-6 grid grid-cols-3 gap-4">
          <Stat label="Sinais" value={loading ? "…" : String(signals.length)} />
          <Stat label="Alto risco" value={loading ? "…" : String(alto)} accent />
          <Stat label="Valor sob atenção" value={loading ? "…" : eur(sob)} />
        </div>
        <div className="mt-6 space-y-3">
          {loading ? (
            <p className="text-sm text-muted">A analisar os dados…</p>
          ) : signals.length === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-surface/40 p-12 text-center text-sm text-muted">
              Nenhum sinal detetado nos dados atuais.
            </div>
          ) : (
            signals.map((s, i) => <SignalCard key={s.id} s={s} rank={i + 1} />)
          )}
        </div>
      </div>
    </div>
  );
}
