import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Header } from "../components/Header";
import { SignalCard } from "../components/SignalCard";
import { getSignals, getCoalitions } from "../api";
import { eur } from "../format";
import type { Signal, Coalition } from "../types";

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-surface/70 p-4">
      <div className="text-[11px] uppercase tracking-wider text-faint">{label}</div>
      <div className={`mt-2 font-mono text-2xl font-medium tnum ${accent ? "text-flag" : "text-gold"}`}>{value}</div>
    </div>
  );
}

function CoalitionCard({ c }: { c: Coalition }) {
  return (
    <div className="rounded-xl border border-flag/30 bg-flag-soft/30 p-4">
      <div className="mb-1 flex items-center gap-2">
        <span className="rounded-full border border-flag/40 bg-flag-soft px-2 py-0.5 text-[10px] uppercase tracking-wider text-flag">Coligação</span>
        <span className="font-mono text-xs text-faint">{c.contractorCount} empresas × {c.authorityCount} entidades</span>
      </div>
      <p className="text-sm text-text">
        <span className="text-muted">Anel de empresas que partilham os mesmos patronos públicos:</span>{" "}
        {c.contractors.slice(0, 4).join(", ")}{c.contractors.length > 4 ? ` +${c.contractors.length - 4}` : ""}.
      </p>
      <div className="mt-1 flex items-center gap-4 text-xs text-faint">
        <span>Patronos: {c.authorities.slice(0, 3).join(", ")}{c.authorities.length > 3 ? "…" : ""}</span>
        <span className="font-mono text-gold tnum">{eur(c.totalValue)}</span>
      </div>
    </div>
  );
}

export function InsightsPage() {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [coalitions, setCoalitions] = useState<Coalition[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    Promise.all([getSignals(), getCoalitions()]).then(([s, c]) => { setSignals(s); setCoalitions(c); setLoading(false); });
  }, []);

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

        {coalitions.length > 0 && (
          <section className="mt-8">
            <h2 className="mb-3 font-display text-xl font-semibold text-text">Coligações detetadas <span className="text-sm font-normal text-faint">({coalitions.length})</span></h2>
            <div className="space-y-3">
              {coalitions.map((c) => <CoalitionCard key={c.id} c={c} />)}
            </div>
          </section>
        )}

        <h2 className="mt-8 mb-3 font-display text-xl font-semibold text-text">Sinais</h2>
        <div className="space-y-3">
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
        <p className="mt-6 text-center text-[11px] text-faint">
          Análise automática sobre dados públicos · <Link to="/explorar" className="underline-offset-2 hover:text-gold hover:underline">explorar contratos</Link>
        </p>
      </div>
    </div>
  );
}
