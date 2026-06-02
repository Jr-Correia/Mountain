import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Header } from "../components/Header";
import { SignalCard } from "../components/SignalCard";
import { getSignals, getCoalitions } from "../api";
import { eur, num, signalTypeLabel } from "../format";
import type { Signal, Coalition } from "../types";

const TYPE_COLOR: Record<string, string> = {
  fracionamento: "#e5575b", concentracao: "#d8a64a", predominancia_ajuste: "#6ea8fe",
  perto_limite: "#4ec5b8", derrapagem: "#e5575b", fim_de_ano: "#b07cff",
  captura_fornecedor: "#e07a3c", anomalia_temporal: "#7c9cff",
};
const SEV = [
  { key: "", label: "Todos", color: "#9aa2b1" },
  { key: "alto", label: "Alto", color: "#e5575b" },
  { key: "medio", label: "Médio", color: "#d8a64a" },
  { key: "baixo", label: "Baixo", color: "#4ec5b8" },
];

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
        <span className="text-muted">Anel de empresas que partilham os mesmos patronos:</span>{" "}
        {c.contractors.slice(0, 4).join(", ")}{c.contractors.length > 4 ? ` +${c.contractors.length - 4}` : ""}.
      </p>
      <div className="mt-1 flex items-center gap-4 text-xs text-faint">
        <span className="truncate">Patronos: {c.authorities.slice(0, 3).join(", ")}{c.authorities.length > 3 ? "…" : ""}</span>
        <span className="shrink-0 font-mono text-gold tnum">{eur(c.totalValue)}</span>
      </div>
    </div>
  );
}

const PAGE = 40;

export function InsightsPage() {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [coalitions, setCoalitions] = useState<Coalition[]>([]);
  const [loading, setLoading] = useState(true);
  const [sevF, setSevF] = useState("");
  const [typeF, setTypeF] = useState("");
  const [page, setPage] = useState(PAGE);
  const [showCoal, setShowCoal] = useState(false);
  const [strategies, setStrategies] = useState<any[]>([]);

  useEffect(() => {
    Promise.all([getSignals(), getCoalitions()]).then(([s, c]) => { setSignals(s); setCoalitions(c); setLoading(false); });
    fetch("/api/signals/strategies").then((r) => r.json()).then((s) => Array.isArray(s) && setStrategies(s)).catch(() => {});
  }, []);
  useEffect(() => { setPage(PAGE); }, [sevF, typeF]);

  const alto = signals.filter((s) => s.severity === "alto").length;
  const sob = signals.reduce((a, s) => a + (s.totalValue || 0), 0);

  const byType = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of signals) m.set(s.type, (m.get(s.type) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [signals]);
  const maxType = byType[0]?.[1] ?? 1;

  const filtered = useMemo(
    () => signals.filter((s) => (sevF === "" || s.severity === sevF) && (typeF === "" || s.type === typeF)),
    [signals, sevF, typeF]
  );

  return (
    <div className="min-h-screen">
      <Header right={<span className="font-mono text-xs tnum">{loading ? "…" : `${num(signals.length)} sinais`}</span>} />
      <div className="mx-auto max-w-5xl px-6 py-8 lg:px-8">
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">Sinais automáticos</h1>
          <p className="mt-1 text-sm text-muted">
            O que merece atenção — <span className="text-gold">pistas, não veredictos</span>. Gerado automaticamente sobre os dados públicos.
          </p>
        </div>

        {strategies.length > 0 && (
          <details className="mt-4 rounded-xl border border-line bg-surface/70 p-4">
            <summary className="cursor-pointer text-[11px] uppercase tracking-wider text-faint transition hover:text-muted">
              Como detetamos — metodologia ({strategies.length} estratégias)
            </summary>
            <ul className="mt-3 space-y-3">
              {strategies.map((s) => (
                <li key={s.type} className="border-l-2 pl-3" style={{ borderColor: TYPE_COLOR[s.type] ?? "#9aa2b1" }}>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-text">{s.label}</span>
                    <span className="rounded-full border border-line px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-faint">{s.strength}</span>
                  </div>
                  {s.hypothesis && <p className="mt-0.5 text-xs text-muted">{s.hypothesis}</p>}
                  {s.rule && <p className="mt-0.5 font-mono text-[11px] text-faint">{s.rule}</p>}
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Sinais" value={loading ? "…" : num(signals.length)} />
          <Stat label="Alto risco" value={loading ? "…" : num(alto)} accent />
          <Stat label="Valor sob atenção" value={loading ? "…" : eur(sob)} />
          <Stat label="Coligações" value={loading ? "…" : num(coalitions.length)} />
        </div>

        {/* Distribuição por tipo (clicável = filtro) */}
        {byType.length > 0 && (
          <div className="mt-5 rounded-xl border border-line bg-surface/70 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-[11px] uppercase tracking-wider text-faint">Por tipo de sinal — clica para filtrar</h3>
              {typeF && <button onClick={() => setTypeF("")} className="text-[11px] text-gold hover:underline">limpar</button>}
            </div>
            <div className="space-y-1.5">
              {byType.map(([t, n]) => {
                const active = typeF === t;
                const color = TYPE_COLOR[t] ?? "#9aa2b1";
                return (
                  <button key={t} onClick={() => setTypeF(active ? "" : t)} className="flex w-full items-center gap-3 text-left">
                    <span className={`w-44 shrink-0 truncate text-xs ${active ? "text-text" : "text-muted"}`}>{signalTypeLabel[t] ?? t}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-ink-2">
                      <span className="block h-full rounded-full transition-all" style={{ width: `${Math.max(3, (n / maxType) * 100)}%`, background: color, opacity: active || !typeF ? 1 : 0.5 }} />
                    </span>
                    <span className="w-12 shrink-0 text-right font-mono text-xs text-faint tnum">{num(n)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Coligações */}
        {coalitions.length > 0 && (
          <section className="mt-6">
            <h2 className="mb-3 font-display text-xl font-semibold text-text">Coligações detetadas <span className="text-sm font-normal text-faint">({coalitions.length})</span></h2>
            <div className="space-y-3">
              {(showCoal ? coalitions : coalitions.slice(0, 6)).map((c) => <CoalitionCard key={c.id} c={c} />)}
            </div>
            {coalitions.length > 6 && (
              <button onClick={() => setShowCoal((v) => !v)} className="mt-3 text-xs text-muted hover:text-gold">
                {showCoal ? "mostrar menos" : `mostrar todas (${coalitions.length}) →`}
              </button>
            )}
          </section>
        )}

        {/* Lista de sinais + filtros */}
        <div className="mt-8 mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-semibold text-text">Sinais</h2>
          <div className="flex gap-1.5">
            {SEV.map((s) => (
              <button key={s.key} onClick={() => setSevF(s.key)}
                className={`rounded-full border px-2.5 py-1 text-xs transition ${sevF === s.key ? "text-ink" : "text-muted hover:text-text"}`}
                style={sevF === s.key ? { background: s.color, borderColor: s.color } : { borderColor: "#262c38" }}>
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <p className="text-sm text-muted">A analisar os dados…</p>
        ) : filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line bg-surface/40 p-12 text-center text-sm text-muted">Nenhum sinal com estes filtros.</div>
        ) : (
          <>
            <p className="mb-3 text-xs text-faint">A mostrar {Math.min(page, filtered.length)} de {num(filtered.length)}{typeF ? ` · ${signalTypeLabel[typeF] ?? typeF}` : ""}.</p>
            <div className="space-y-3">
              {filtered.slice(0, page).map((s, i) => <SignalCard key={s.id} s={s} rank={i + 1} />)}
            </div>
            {page < filtered.length && (
              <button onClick={() => setPage((p) => p + PAGE)} className="mt-4 w-full rounded-md border border-line py-2 text-sm text-muted transition hover:border-gold/40 hover:text-text">
                Mostrar mais ({num(filtered.length - page)} restantes)
              </button>
            )}
          </>
        )}

        <p className="mt-8 text-center text-[11px] text-faint">
          Análise automática sobre dados públicos · <Link to="/explorar" className="underline-offset-2 hover:text-gold hover:underline">explorar contratos</Link>
        </p>
      </div>
    </div>
  );
}
