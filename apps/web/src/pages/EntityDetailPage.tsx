import { useEffect, useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Header } from "../components/Header";
import { getEntityContracts, getEntitySignals } from "../api";
import { Skeleton, SkeletonCards } from "../components/Skeleton";
import { eur, num, dateLabel, entityLabel, signalTypeLabel, severityStyle } from "../format";
import type { Entity, Contract, Signal } from "../types";

export function EntityDetailPage() {
  const { id } = useParams();
  const [entity, setEntity] = useState<Entity | null>(null);
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [signals, setSignals] = useState<Signal[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    getEntityContracts(id)
      .then((r) => {
        if (!r || (r as any).error || !r.entity) { setNotFound(true); return; }
        setEntity(r.entity);
        setContracts(r.contracts ?? []);
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
    getEntitySignals(id).then(setSignals).catch(() => {});
  }, [id]);

  // Sinais de risco agrupados por estratégia (porque é que a entidade é suspeita).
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

  // Ego-rede: agrega os contratos pela CONTRAPARTE (o outro lado da relação).
  const counterparties = useMemo(() => {
    if (!entity) return [];
    const m = new Map<string, { name: string; role: "authority" | "contractor"; count: number; value: number }>();
    for (const c of contracts) {
      const entityIsContractor = entity.nif != null && c.contractorNif === entity.nif;
      const name = entityIsContractor ? c.contractingAuthority : c.contractor;
      if (!name) continue;
      const role = entityIsContractor ? "authority" : "contractor";
      const e = m.get(name) ?? { name, role, count: 0, value: 0 };
      e.count++; e.value += c.valueEur ?? 0;
      m.set(name, e);
    }
    return [...m.values()].sort((a, b) => b.value - a.value).slice(0, 12);
  }, [entity, contracts]);

  const maxCp = Math.max(1, ...counterparties.map((c) => c.value));

  if (notFound) {
    return (
      <div className="min-h-screen">
        <Header />
        <div className="mx-auto max-w-3xl px-6 py-16 text-center lg:px-8">
          <p className="text-muted">Entidade não encontrada.</p>
          <Link to="/entidades" className="mt-3 inline-block text-sm text-gold underline-offset-2 hover:underline">← voltar às entidades</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Header right={entity ? <span className="font-mono text-xs tnum">{num(entity.numContracts)} contratos</span> : undefined} />
      <div className="mx-auto max-w-[1100px] px-6 py-8 lg:px-8">
        <Link to="/entidades" className="text-sm text-muted transition hover:text-gold">← entidades</Link>

        {loading || !entity ? (
          <div className="rise mt-4 space-y-6">
            <Skeleton className="h-8 w-2/3" />
            <SkeletonCards n={4} />
            <Skeleton className="h-48 w-full" />
          </div>
        ) : (
          <div className="rise mt-4 space-y-6">
            {/* Cabeçalho */}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                {entity.nif && <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-muted">NIF {entity.nif}</span>}
                {entity.countryCode && entity.countryCode !== "PT" && (
                  <span className="rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[11px] text-muted">{entity.country ?? entity.countryCode}</span>
                )}
                {entity.asAuthorityValue > entity.asContractorValue
                  ? <span className="rounded-full border border-teal/30 bg-teal/10 px-2 py-0.5 text-[11px] text-teal">Adjudicante</span>
                  : <span className="rounded-full border border-gold/40 bg-gold-soft px-2 py-0.5 text-[11px] text-gold">Adjudicatário</span>}
              </div>
              <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-text">{entityLabel(entity.name)}</h1>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                ["Contratos", num(entity.numContracts)],
                ["€ adjudicatário", entity.asContractorValue ? eur(entity.asContractorValue) : "—"],
                ["€ adjudicante", entity.asAuthorityValue ? eur(entity.asAuthorityValue) : "—"],
                ["Contrapartes", num(counterparties.length)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg border border-line bg-surface-2 p-4">
                  <div className="text-xs text-faint">{k}</div>
                  <div className="mt-1 font-display text-lg font-semibold text-text tnum">{v}</div>
                </div>
              ))}
            </div>

            {/* Sinais de risco — porque é que esta entidade é suspeita */}
            {signalGroups.length > 0 && (
              <section>
                <h2 className="mb-3 font-display text-lg font-semibold text-text">
                  Sinais de risco <span className="font-mono text-sm text-faint">({signals.length})</span>
                </h2>
                <div className="space-y-2">
                  {signalGroups.map((g) => {
                    const st = severityStyle(g.severity);
                    return (
                      <div key={g.type} className="rounded-lg border border-line bg-surface p-3">
                        <div className="flex items-center gap-2">
                          <span className={`rounded-full border px-2 py-0.5 text-[11px] ${st.pill}`}>{st.label}</span>
                          <span className="text-sm font-medium text-text">{signalTypeLabel[g.type] ?? g.type}</span>
                          <span className="ml-auto font-mono text-xs text-faint tnum">{g.count}×</span>
                        </div>
                        <p className="mt-1.5 text-xs leading-snug text-muted">{g.sample}</p>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-2 text-[11px] text-faint">Pistas geradas por regras sobre dados públicos — não são veredictos.</p>
              </section>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.3fr]">
              {/* Ego-rede: principais contrapartes */}
              <section>
                <h2 className="mb-3 font-display text-lg font-semibold text-text">Principais contrapartes</h2>
                {counterparties.length === 0 ? (
                  <p className="text-sm text-faint">Sem contratos ligados no dataset carregado.</p>
                ) : (
                  <div className="space-y-2">
                    {counterparties.map((cp) => (
                      <div key={cp.name} className="text-sm">
                        <div className="flex items-baseline justify-between gap-2">
                          <Link
                            to={`/explorar?${cp.role}=${encodeURIComponent(entityLabel(cp.name))}`}
                            className="truncate text-text underline-offset-2 transition hover:text-gold hover:underline"
                          >
                            {entityLabel(cp.name)}
                          </Link>
                          <span className="shrink-0 font-mono text-xs text-muted tnum">{eur(cp.value)}</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded bg-surface-2">
                          <div className="h-full rounded bg-gradient-to-r from-gold/70 to-gold/20" style={{ width: `${(cp.value / maxCp) * 100}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-4 flex gap-3 text-xs">
                  <Link to={`/rede`} className="text-muted underline-offset-2 transition hover:text-gold hover:underline">ver na rede 3D →</Link>
                  <Link to={`/explorar?${entity.asContractorValue >= entity.asAuthorityValue ? "contractor" : "authority"}=${encodeURIComponent(entityLabel(entity.name))}`}
                    className="text-muted underline-offset-2 transition hover:text-gold hover:underline">explorar contratos →</Link>
                </div>
              </section>

              {/* Contratos */}
              <section>
                <h2 className="mb-3 font-display text-lg font-semibold text-text">Contratos recentes</h2>
                <div className="overflow-hidden rounded-xl border border-line">
                  <table className="w-full text-sm">
                    <tbody>
                      {contracts.map((c) => (
                        <tr key={c.id} className="border-b border-line/60 last:border-0 hover:bg-surface-2/40">
                          <td className="px-3 py-2.5">
                            <Link to={`/contratos/${c.id}`} className="text-text underline-offset-2 transition hover:text-gold hover:underline">
                              {(c.objectDescription ?? "(sem objeto)").slice(0, 70)}
                            </Link>
                            <div className="mt-0.5 text-[11px] text-faint">{dateLabel(c.publicationDate)}</div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs text-muted tnum whitespace-nowrap">{eur(c.valueEur)}</td>
                        </tr>
                      ))}
                      {contracts.length === 0 && (
                        <tr><td className="px-3 py-6 text-center text-sm text-faint">Sem contratos.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
