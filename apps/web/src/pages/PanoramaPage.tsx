/**
 * PanoramaPage — Estado da Nação (/panorama)
 *
 * Capa geral da plataforma: KPIs, maiores indícios, casos em destaque,
 * hubs de contratação e últimos eventos — tudo num só ecrã.
 *
 * Endpoint consumido (degrada graciosamente):
 *   GET /overview → { counts, topSignals, recentCases, topHubs, recentEvents, currentPower }
 */

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Header } from "../components/Header";

const BASE = "/api";

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface Counts {
  contracts: number;
  entities: number;
  signals: number;
  cases: number;
  events: number;
  governments?: number;
}

interface TopSignal {
  id: string;
  type: string;
  severity: string;
  score: number;
  title: string;
  authority: string;
  contractor: string;
  totalValue: number;
}

interface GovernedBy {
  pm: string;
  parties: string[];
}

interface RecentCase {
  id: string;
  name: string;
  status: string;
  startDate: string | null;
  governedBy: GovernedBy | null;
}

interface TopHub {
  label: string;
  type: string;
  value: number;
  count: number;
}

interface RecentEvent {
  id: string;
  type: string;
  title: string;
  occurredAt: string;
  severity: string;
  region: string;
}

interface CurrentPower {
  government: {
    number: number;
    name: string;
    pm: string;
    parties: string[];
  } | null;
  president: {
    holder: string;
  } | null;
}

interface OverviewData {
  counts: Counts;
  topSignals: TopSignal[];
  recentCases: RecentCase[];
  topHubs: TopHub[];
  recentEvents: RecentEvent[];
  currentPower: CurrentPower;
}

// ─── Helper fetch ─────────────────────────────────────────────────────────────

async function apiFetch<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${BASE}${path}`);
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

// ─── Utilitários ──────────────────────────────────────────────────────────────

function formatEur(v: number): string {
  if (v >= 1e12) return `${(v / 1e12).toFixed(1)} B€`;
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)} Mil M€`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)} M€`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(0)} k€`;
  return `${v.toLocaleString("pt-PT")} €`;
}

function formatCount(v: number): string {
  return v.toLocaleString("pt-PT");
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return iso.slice(0, 10);
}

// ─── Cores de severidade ──────────────────────────────────────────────────────

const SEV_CONFIG: Record<string, { label: string; bg: string; border: string; text: string }> = {
  critical: {
    label: "Crítico",
    bg: "bg-red-600/15",
    border: "border-red-600/40",
    text: "text-red-400",
  },
  high: {
    label: "Alto",
    bg: "bg-orange-500/15",
    border: "border-orange-500/40",
    text: "text-orange-400",
  },
  medium: {
    label: "Médio",
    bg: "bg-amber-500/15",
    border: "border-amber-500/40",
    text: "text-amber-400",
  },
  low: {
    label: "Baixo",
    bg: "bg-neutral-600/20",
    border: "border-neutral-500/30",
    text: "text-neutral-400",
  },
};

function getSevConfig(sev: string) {
  return (
    SEV_CONFIG[sev?.toLowerCase()] ?? {
      label: sev ?? "—",
      bg: "bg-neutral-600/20",
      border: "border-neutral-500/30",
      text: "text-neutral-400",
    }
  );
}

// ─── Estados de estado de casos ───────────────────────────────────────────────

const CASE_STATUS: Record<string, string> = {
  investigação: "text-amber-400",
  julgamento: "text-orange-400",
  condenação: "text-red-400",
  absolvição: "text-neutral-400",
  arquivado: "text-neutral-400",
};

function caseStatusColor(s: string): string {
  return CASE_STATUS[s?.toLowerCase()] ?? "text-faint";
}

// ─── Skeleton ─────────────────────────────────────────────────────────────────

function SkeletonRow() {
  return (
    <div className="animate-pulse space-y-1.5 py-2">
      <div className="h-3 w-3/4 rounded bg-line" />
      <div className="h-2 w-1/2 rounded bg-line" />
    </div>
  );
}

function PanelSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-1 divide-y divide-line">
      {Array.from({ length: rows }).map((_, i) => (
        <SkeletonRow key={i} />
      ))}
    </div>
  );
}

// ─── KPI Card ─────────────────────────────────────────────────────────────────

function KpiCard({
  label,
  value,
  accent = false,
  loading,
}: {
  label: string;
  value: string;
  accent?: boolean;
  loading: boolean;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface/70 px-4 py-4 flex flex-col items-center text-center">
      <div className="text-[10px] uppercase tracking-wider text-faint mb-1">{label}</div>
      {loading ? (
        <div className="h-6 w-20 rounded bg-line animate-pulse" />
      ) : (
        <div className={`font-mono text-xl font-semibold tnum ${accent ? "text-flag" : "text-gold"}`}>
          {value}
        </div>
      )}
    </div>
  );
}

// ─── Painel genérico com cabeçalho + "ver mais" ───────────────────────────────

function Panel({
  title,
  to,
  children,
}: {
  title: string;
  to: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-line bg-surface/70 flex flex-col">
      <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-line">
        <span className="text-[11px] uppercase tracking-wider text-faint">{title}</span>
        <Link
          to={to}
          className="text-[11px] text-gold hover:text-gold/70 transition underline-offset-2 hover:underline"
        >
          ver mais →
        </Link>
      </div>
      <div className="px-5 py-3 flex-1">{children}</div>
    </div>
  );
}

// ─── Painel: Maiores indícios ─────────────────────────────────────────────────

function SignalsPanel({
  signals,
  loading,
}: {
  signals: TopSignal[];
  loading: boolean;
}) {
  return (
    <Panel title="Maiores indícios" to="/integridade">
      {loading ? (
        <PanelSkeleton rows={5} />
      ) : signals.length === 0 ? (
        <p className="text-xs text-muted py-4 text-center">Sem sinais disponíveis.</p>
      ) : (
        <div className="space-y-0 divide-y divide-line">
          {signals.slice(0, 6).map((s) => {
            const sev = getSevConfig(s.severity);
            return (
              <div key={s.id} className="py-2.5 flex items-start gap-2.5">
                <span
                  className={`mt-0.5 shrink-0 inline-flex items-center rounded border px-1.5 py-0.5 text-[9px] uppercase tracking-wider font-medium ${sev.bg} ${sev.border} ${sev.text}`}
                >
                  {sev.label}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-text leading-snug truncate">{s.title}</p>
                  <p className="text-[10px] text-faint mt-0.5 truncate">
                    {s.authority}
                    {s.contractor ? ` · ${s.contractor}` : ""}
                  </p>
                </div>
                {s.totalValue > 0 && (
                  <span className="shrink-0 font-mono text-[10px] text-flag">
                    {formatEur(s.totalValue)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

// ─── Painel: Casos em destaque ────────────────────────────────────────────────

function CasesPanel({
  cases,
  loading,
}: {
  cases: RecentCase[];
  loading: boolean;
}) {
  return (
    <Panel title="Casos em destaque" to="/casos">
      {loading ? (
        <PanelSkeleton rows={5} />
      ) : cases.length === 0 ? (
        <p className="text-xs text-muted py-4 text-center">Sem casos registados.</p>
      ) : (
        <div className="space-y-0 divide-y divide-line">
          {cases.slice(0, 6).map((c) => (
            <div key={c.id} className="py-2.5">
              <div className="flex items-start gap-2">
                <span className={`shrink-0 text-[10px] font-medium mt-0.5 ${caseStatusColor(c.status)}`}>
                  {c.status}
                </span>
                <p className="text-xs text-text leading-snug flex-1 min-w-0 truncate">{c.name}</p>
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[10px] text-faint">
                {c.startDate && (
                  <span className="font-mono">{c.startDate.slice(0, 7)}</span>
                )}
                {c.governedBy && (
                  <span>
                    governava:{" "}
                    <span className="text-amber-400/80">{c.governedBy.pm}</span>
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

// ─── Painel: Hubs de contratação ──────────────────────────────────────────────

function HubsPanel({
  hubs,
  loading,
}: {
  hubs: TopHub[];
  loading: boolean;
}) {
  const maxVal = hubs[0]?.value ?? 1;
  return (
    <Panel title="Hubs de contratação" to="/explorar">
      {loading ? (
        <PanelSkeleton rows={5} />
      ) : hubs.length === 0 ? (
        <p className="text-xs text-muted py-4 text-center">Sem dados de contratação.</p>
      ) : (
        <div className="space-y-2.5">
          {hubs.slice(0, 7).map((h, i) => (
            <div key={i} className="flex items-center gap-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="text-[11px] text-text truncate">{h.label}</span>
                  <span className="shrink-0 font-mono text-[10px] text-gold">
                    {formatEur(h.value)}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-ink-2 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gold/60 transition-all"
                    style={{ width: `${Math.max(3, (h.value / maxVal) * 100)}%` }}
                  />
                </div>
                <div className="mt-0.5 text-[9px] text-faint">
                  {formatCount(h.count)} contratos
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}

// ─── Painel: Últimos eventos ──────────────────────────────────────────────────

function EventsPanel({
  events,
  loading,
}: {
  events: RecentEvent[];
  loading: boolean;
}) {
  return (
    <Panel title="Últimos eventos" to="/situacao">
      {loading ? (
        <PanelSkeleton rows={5} />
      ) : events.length === 0 ? (
        <p className="text-xs text-muted py-4 text-center">Sem eventos recentes.</p>
      ) : (
        <div className="space-y-0 divide-y divide-line">
          {events.slice(0, 6).map((e) => {
            const sev = getSevConfig(e.severity);
            return (
              <div key={e.id} className="py-2.5 flex items-start gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`shrink-0 inline-flex items-center rounded border px-1 py-0.5 text-[9px] uppercase tracking-wider ${sev.border} ${sev.text}`}
                    >
                      {e.type}
                    </span>
                    {e.region && (
                      <span className="text-[9px] text-faint">{e.region}</span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-text leading-snug line-clamp-2">{e.title}</p>
                </div>
                <span className="shrink-0 font-mono text-[9px] text-faint">
                  {formatDate(e.occurredAt)}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

// ─── Cabeçalho de poder ───────────────────────────────────────────────────────

function PowerHeader({
  power,
  loading,
}: {
  power: CurrentPower | null;
  loading: boolean;
}) {
  const today = new Date().toLocaleDateString("pt-PT", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  if (loading) {
    return (
      <div className="rounded-xl border border-line bg-surface/70 px-6 py-5 animate-pulse">
        <div className="h-4 w-2/3 rounded bg-line mb-2" />
        <div className="h-3 w-1/3 rounded bg-line" />
      </div>
    );
  }

  const gov = power?.government;
  const pres = power?.president;

  return (
    <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-6 py-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="space-y-1">
          {gov ? (
            <p className="text-sm text-text leading-relaxed">
              Hoje governa o{" "}
              <span className="font-semibold text-amber-400">{gov.name}</span>
              {" "}(PM{" "}
              <span className="text-amber-400">{gov.pm}</span>
              {gov.parties.length > 0 && (
                <span className="text-faint text-xs"> · {gov.parties.join(", ")}</span>
              )}
              ){pres ? "; " : "."}
              {pres && (
                <>
                  Presidente{" "}
                  <span className="font-semibold text-text">{pres.holder}</span>.
                </>
              )}
            </p>
          ) : (
            <p className="text-sm text-muted">Informação de poder não disponível.</p>
          )}
          <p className="text-[11px] text-faint capitalize">{today}</p>
        </div>
        <div className="shrink-0">
          <span className="inline-flex items-center rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-[10px] uppercase tracking-wider text-amber-400/80">
            Estado da Nação
          </span>
        </div>
      </div>
    </div>
  );
}

// ─── Faixa de KPIs ────────────────────────────────────────────────────────────

function KpiStrip({
  counts,
  loading,
}: {
  counts: Counts | null;
  loading: boolean;
}) {
  const items = [
    { label: "Contratos", value: counts ? formatCount(counts.contracts) : "—", accent: false },
    { label: "Entidades", value: counts ? formatCount(counts.entities) : "—", accent: false },
    { label: "Sinais de alerta", value: counts ? formatCount(counts.signals) : "—", accent: true },
    { label: "Casos", value: counts ? formatCount(counts.cases) : "—", accent: true },
    { label: "Eventos", value: counts ? formatCount(counts.events) : "—", accent: false },
    ...(counts?.governments != null
      ? [{ label: "Governos", value: formatCount(counts.governments), accent: false }]
      : []),
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {items.slice(0, 5).map((item) => (
        <KpiCard
          key={item.label}
          label={item.label}
          value={item.value}
          accent={item.accent}
          loading={loading}
        />
      ))}
    </div>
  );
}

// ─── Página principal ─────────────────────────────────────────────────────────

export function PanoramaPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError(false);
    apiFetch<OverviewData>("/overview")
      .then((d) => {
        if (d) setData(d);
        else setError(true);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen">
      <Header />

      <div className="mx-auto max-w-6xl px-6 py-8 lg:px-8 space-y-6">

        {/* Cabeçalho da página */}
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">
            Estado da Nação
          </h1>
          <p className="mt-1 text-sm text-muted">
            Visão geral em tempo real —{" "}
            <span className="text-gold">poder, contratos, indícios e alertas</span>{" "}
            num único ecrã.
          </p>
        </div>

        {/* Bloco de poder atual */}
        <PowerHeader
          power={data?.currentPower ?? null}
          loading={loading}
        />

        {/* Erro global */}
        {!loading && error && (
          <div className="rounded-xl border border-line bg-surface/70 px-5 py-8 text-center">
            <p className="text-sm text-muted">
              Não foi possível carregar o panorama. A API pode estar indisponível.
            </p>
            <p className="mt-1 text-xs text-faint">
              Endpoint: <span className="font-mono">/api/overview</span>
            </p>
          </div>
        )}

        {/* KPIs */}
        {(!error || loading) && (
          <KpiStrip counts={data?.counts ?? null} loading={loading} />
        )}

        {/* Grelha de 4 painéis 2×2 */}
        {(!error || loading) && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SignalsPanel signals={data?.topSignals ?? []} loading={loading} />
            <CasesPanel cases={data?.recentCases ?? []} loading={loading} />
            <HubsPanel hubs={data?.topHubs ?? []} loading={loading} />
            <EventsPanel events={data?.recentEvents ?? []} loading={loading} />
          </div>
        )}

        {/* Ligações rápidas */}
        {!loading && !error && (
          <div className="flex flex-wrap gap-2 pt-2">
            {[
              { label: "Histórico", to: "/historico" },
              { label: "Casos", to: "/casos" },
              { label: "Integridade", to: "/integridade" },
              { label: "Situação", to: "/situacao" },
              { label: "Sociedade", to: "/sociedade" },
              { label: "Rede 3D", to: "/rede" },
            ].map((l) => (
              <Link
                key={l.to}
                to={l.to}
                className="rounded-lg border border-line bg-surface/50 px-3 py-1.5 text-xs text-muted hover:text-text hover:border-line-soft transition"
              >
                {l.label}
              </Link>
            ))}
          </div>
        )}

        {/* Disclaimer */}
        <p className="text-center text-[11px] text-faint leading-relaxed pt-2 border-t border-line">
          Indícios, não veredictos — os dados apresentados são de fontes públicas e
          constituem sinais de análise, não imputação de responsabilidade. Presunção de
          inocência em vigor. Consulta as fontes originais para informação oficial.
        </p>
      </div>
    </div>
  );
}
