import { useEffect, useState } from "react";
import { Header } from "../components/Header";
import { getStrategies, getSignalSummary, getIngestStatus } from "../api";
import { eur, num, dateLabel, signalTypeLabel } from "../format";
import type { Strategy, IngestStatus } from "../types";

const strengthStyle: Record<string, string> = {
  alto: "border-flag/40 bg-flag-soft text-flag",
  medio: "border-gold/40 bg-gold-soft text-gold",
  exploratorio: "border-line bg-surface-2 text-muted",
};
const strengthLabel: Record<string, string> = { alto: "Sinal forte", medio: "Sinal médio", exploratorio: "Exploratório" };

export function EstrategiasPage() {
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [counts, setCounts] = useState<Record<string, { n: number; value: number }>>({});
  const [status, setStatus] = useState<IngestStatus | null>(null);

  useEffect(() => {
    getStrategies().then(setStrategies);
    // Resumo leve (contagem+valor por tipo) em vez de buscar os milhares de sinais.
    getSignalSummary().then((rows) => {
      const c: Record<string, { n: number; value: number }> = {};
      for (const s of rows) c[s.type] = { n: s.count, value: s.totalValue };
      setCounts(c);
    });
  }, []);

  // Auto-refresh do estado de ingestão — vê o backfill a encher aos poucos.
  useEffect(() => {
    let alive = true;
    const tick = () => getIngestStatus().then((s) => alive && setStatus(s));
    tick();
    const id = setInterval(tick, 4000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  const maxYear = Math.max(1, ...(status?.coverage.byYear.map((y) => y.count) ?? [1]));
  const running = status?.runs.find((r) => r.status === "running");

  return (
    <div className="min-h-screen">
      <Header right={<span className="font-mono text-xs tnum">{status ? `${num(status.coverage.total)} contratos` : "…"}</span>} />
      <div className="mx-auto max-w-[1400px] space-y-10 px-6 py-8 lg:px-8">
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">Estratégias & Cobertura</h1>
          <p className="mt-1 text-sm text-muted">
            Como o Mountain procura pistas de risco, e que dados já estão carregados. As estratégias geram <strong>pistas</strong>, não veredictos.
          </p>
        </div>

        {/* Estratégias de deteção */}
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-text">Estratégias de deteção</h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {strategies.map((s) => {
              const c = counts[s.type];
              return (
                <div key={s.type} className="rounded-xl border border-line bg-surface p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-base font-semibold text-text">{s.label}</h3>
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${strengthStyle[s.strength]}`}>
                      {strengthLabel[s.strength]}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-muted">{s.hypothesis}</p>
                  <p className="mt-2 font-mono text-xs leading-relaxed text-faint">{s.rule}</p>
                  <div className="mt-3 border-t border-line/60 pt-3 text-sm">
                    {c ? (
                      <span className="text-text">{num(c.n)} pistas · {eur(c.value)}</span>
                    ) : (
                      <span className="text-faint">sem pistas neste momento</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Cobertura de dados */}
        <section className="space-y-4">
          <div className="flex items-baseline justify-between">
            <h2 className="font-display text-xl font-semibold text-text">Cobertura de contratos por ano</h2>
            {running && (
              <span className="animate-pulse font-mono text-xs text-gold">
                a carregar {running.source.split("/").pop()} · {num(running.records_seen)}…
              </span>
            )}
          </div>
          <div className="space-y-2 rounded-xl border border-line bg-surface p-5">
            {(status?.coverage.byYear ?? []).map((y) => (
              <div key={y.year} className="flex items-center gap-3 text-sm">
                <span className="w-12 shrink-0 font-mono text-faint tnum">{y.year}</span>
                <div className="h-5 flex-1 overflow-hidden rounded bg-surface-2">
                  <div className="h-full rounded bg-gradient-to-r from-teal/70 to-teal/30" style={{ width: `${(y.count / maxYear) * 100}%` }} />
                </div>
                <span className="w-24 shrink-0 text-right font-mono text-muted tnum">{num(y.count)}</span>
              </div>
            ))}
            {!status && <div className="text-sm text-muted">A carregar…</div>}
          </div>
          {status && (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                ["Contratos", num(status.coverage.total)],
                ["Entidades", num(status.entities.total)],
                ["Adjudicantes", num(status.entities.authorities)],
                ["Adjudicatários", num(status.entities.contractors)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg border border-line bg-surface-2 p-4">
                  <div className="text-xs text-faint">{k}</div>
                  <div className="mt-1 font-display text-xl font-semibold text-text tnum">{v}</div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Execuções recentes */}
        <section className="space-y-4">
          <h2 className="font-display text-xl font-semibold text-text">Ingestões recentes</h2>
          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full text-sm">
              <thead className="border-b border-line bg-surface-2/50 text-left text-xs uppercase tracking-wide text-faint">
                <tr>
                  <th className="px-4 py-3 font-medium">Fonte</th>
                  <th className="px-4 py-3 font-medium">Estado</th>
                  <th className="px-4 py-3 text-right font-medium">Vistos</th>
                  <th className="px-4 py-3 text-right font-medium">Inseridos</th>
                  <th className="px-4 py-3 font-medium">Início</th>
                </tr>
              </thead>
              <tbody>
                {(status?.runs ?? []).slice(0, 15).map((r) => (
                  <tr key={r.id} className="border-b border-line/60 last:border-0">
                    <td className="px-4 py-2.5 text-text">{r.source}</td>
                    <td className="px-4 py-2.5">
                      <span className={`rounded-full border px-2 py-0.5 text-[11px] ${
                        r.status === "done" ? "border-teal/30 bg-teal/10 text-teal"
                        : r.status === "error" ? "border-flag/40 bg-flag-soft text-flag"
                        : "border-gold/40 bg-gold-soft text-gold animate-pulse"}`}>{r.status}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono text-muted tnum">{num(r.records_seen)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-muted tnum">{num(r.records_upserted)}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-faint">{dateLabel(r.started_at?.slice(0, 10))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
