/**
 * ComparadorPage — Comparador de Governos (/comparar)
 *
 * Dois seletores para escolher Governo A e Governo B.
 * Comparação lado a lado: PM, partidos, período, duração, contratos,
 * despesa pública, despesa/dia e sinais.
 * Barras comparativas (recharts) para as métricas principais.
 *
 * Endpoint consumido:
 *   GET /power/governments → GovernmentRecord[]
 */

import { useEffect, useState, useMemo } from "react";
import { Header } from "../components/Header";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";

const BASE = "/api";

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface GovernmentRecord {
  id: string;
  number: number;
  name: string;
  pm: string;
  parties: string[];
  startDate: string;
  endDate: string | null;
  contractCount: number;
  totalSpending: number;
  signalCount: number;
}

// ─── Cores de partido ─────────────────────────────────────────────────────────

const PARTY_COLOR: Record<string, string> = {
  PS: "#e5575b",
  PSD: "#d8a64a",
  "PPD/PSD": "#d8a64a",
  PPD: "#d8a64a",
  CDS: "#6ea8fe",
  "CDS-PP": "#6ea8fe",
  PCP: "#e5575b",
  BE: "#b07cff",
  PAN: "#4ec5b8",
  IL: "#7c9cff",
  CH: "#6ea8fe",
  AD: "#d8a64a",
};

function partyColor(party: string): string {
  return PARTY_COLOR[party] ?? "#9aa2b1";
}

function govAccentColor(parties: string[]): string {
  return parties.length ? partyColor(parties[0]) : "#9aa2b1";
}

// ─── Utilitários ──────────────────────────────────────────────────────────────

/** Formata valor monetário em M€ / Mil M€ */
function eur(v: number): string {
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)} Mil M€`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)} M€`;
  return `${v.toLocaleString("pt-PT")} €`;
}

/** Duração em dias entre startDate e endDate (ou hoje) */
function calcDays(startDate: string, endDate: string | null): number {
  const start = new Date(startDate);
  const end = endDate ? new Date(endDate) : new Date();
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / 86_400_000));
}

/** Formata período "2019-10-26 → 2022-03-30" */
function formatPeriod(startDate: string, endDate: string | null): string {
  const s = startDate.slice(0, 10);
  const e = endDate ? endDate.slice(0, 10) : "presente";
  return `${s} → ${e}`;
}

/** Formata duração em anos + meses (aproximado) */
function formatDuration(days: number): string {
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  if (years > 0 && months > 0) return `${years} ano${years > 1 ? "s" : ""} e ${months} mês${months > 1 ? "es" : ""}`;
  if (years > 0) return `${years} ano${years > 1 ? "s" : ""}`;
  if (months > 0) return `${months} mês${months > 1 ? "es" : ""}`;
  return `${days} dias`;
}

// ─── Fetch helper ─────────────────────────────────────────────────────────────

async function apiFetch<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${BASE}${path}`);
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

// ─── Badge de partido ─────────────────────────────────────────────────────────

function PartyBadge({ party }: { party: string }) {
  const color = partyColor(party);
  return (
    <span
      className="inline-flex items-center rounded border px-2 py-0.5 text-[10px] uppercase tracking-wider font-medium"
      style={{ borderColor: color + "55", color, background: color + "18" }}
    >
      {party}
    </span>
  );
}

// ─── Card de governo ──────────────────────────────────────────────────────────

interface GovStats {
  gov: GovernmentRecord;
  days: number;
  spendingPerDay: number;
  /** A = false, B = true (para label) */
  side: "A" | "B";
  accentColor: string;
  /** Quais métricas este governo "ganha" */
  wins: Set<"spending" | "contracts" | "signals" | "perday">;
}

function GovCard({ stats }: { stats: GovStats }) {
  const { gov, days, spendingPerDay, side, accentColor, wins } = stats;

  const metricRows: { key: keyof typeof wins extends Set<infer K> ? K : never; label: string; value: string; raw: number }[] = [
    { key: "spending" as const, label: "Despesa pública total", value: eur(gov.totalSpending), raw: gov.totalSpending },
    { key: "perday" as const, label: "Despesa por dia", value: eur(spendingPerDay), raw: spendingPerDay },
    { key: "contracts" as const, label: "Nº de contratos", value: gov.contractCount.toLocaleString("pt-PT"), raw: gov.contractCount },
    { key: "signals" as const, label: "Sinais de alerta", value: gov.signalCount.toLocaleString("pt-PT"), raw: gov.signalCount },
  ];

  return (
    <div
      className="flex-1 min-w-0 rounded-xl border bg-surface/70 p-5 space-y-4"
      style={{ borderColor: accentColor + "55" }}
    >
      {/* Cabeçalho */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <span
            className="inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold"
            style={{ background: accentColor + "33", color: accentColor }}
          >
            {side}
          </span>
          <span className="text-[10px] uppercase tracking-wider text-faint">
            {gov.number}º Governo
          </span>
        </div>
        <h2 className="text-lg font-semibold text-text leading-tight">{gov.pm}</h2>
        <p className="text-xs text-muted mt-0.5">{gov.name}</p>
      </div>

      {/* Partidos */}
      <div className="flex flex-wrap gap-1.5">
        {gov.parties.map((p) => (
          <PartyBadge key={p} party={p} />
        ))}
      </div>

      {/* Período e duração */}
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-wider text-faint w-20 shrink-0">Período</span>
          <span className="font-mono text-xs text-text">{formatPeriod(gov.startDate, gov.endDate)}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-wider text-faint w-20 shrink-0">Duração</span>
          <span className="font-mono text-xs text-text">
            {formatDuration(days)}{" "}
            <span className="text-faint">({days.toLocaleString("pt-PT")} dias)</span>
          </span>
        </div>
      </div>

      {/* Métricas */}
      <div className="space-y-2 border-t border-line pt-4">
        {metricRows.map(({ key, label, value }) => {
          const wins_ = wins.has(key);
          return (
            <div key={key} className="flex items-center justify-between gap-2">
              <span className="text-[10px] uppercase tracking-wider text-faint truncate">
                {label}
              </span>
              <span
                className="font-mono text-sm font-medium tnum shrink-0"
                style={{ color: wins_ ? accentColor : "#9aa2b1" }}
              >
                {wins_ && <span className="mr-1 text-[10px]">▲</span>}
                {value}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Gráfico comparativo ──────────────────────────────────────────────────────

interface CompareChartProps {
  govA: GovernmentRecord;
  govB: GovernmentRecord;
  colorA: string;
  colorB: string;
}

function CompareCharts({ govA, govB, colorA, colorB }: CompareChartProps) {
  const labelA = `Gov ${govA.number}º (${govA.pm.split(" ").slice(-1)[0]})`;
  const labelB = `Gov ${govB.number}º (${govB.pm.split(" ").slice(-1)[0]})`;

  const daysA = calcDays(govA.startDate, govA.endDate);
  const daysB = calcDays(govB.startDate, govB.endDate);

  const charts: { title: string; unit: string; dataA: number; dataB: number; format: (v: number) => string }[] = [
    {
      title: "Despesa pública (M€)",
      unit: "M€",
      dataA: govA.totalSpending / 1e6,
      dataB: govB.totalSpending / 1e6,
      format: (v) => `${v.toFixed(1)} M€`,
    },
    {
      title: "Contratos publicados",
      unit: "",
      dataA: govA.contractCount,
      dataB: govB.contractCount,
      format: (v) => v.toLocaleString("pt-PT"),
    },
    {
      title: "Sinais de alerta",
      unit: "",
      dataA: govA.signalCount,
      dataB: govB.signalCount,
      format: (v) => v.toLocaleString("pt-PT"),
    },
    {
      title: "Despesa por dia (k€/dia)",
      unit: "k€/dia",
      dataA: govA.totalSpending / daysA / 1000,
      dataB: govB.totalSpending / daysB / 1000,
      format: (v) => `${v.toFixed(0)} k€`,
    },
  ];

  return (
    <div className="rounded-xl border border-line bg-surface/70 p-5">
      <div className="text-[11px] uppercase tracking-wider text-faint mb-4">Comparação visual</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        {charts.map(({ title, dataA, dataB, format }) => {
          const data = [
            { name: labelA, value: dataA, color: colorA },
            { name: labelB, value: dataB, color: colorB },
          ];
          const max = Math.max(dataA, dataB);

          return (
            <div key={title}>
              <p className="text-[11px] text-faint mb-2 uppercase tracking-wider">{title}</p>
              <ResponsiveContainer width="100%" height={80}>
                <BarChart
                  data={data}
                  layout="vertical"
                  margin={{ top: 0, right: 8, bottom: 0, left: 0 }}
                  barSize={18}
                >
                  <XAxis
                    type="number"
                    domain={[0, max * 1.1 || 1]}
                    hide
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={120}
                    tick={{ fill: "#9aa2b1", fontSize: 10 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(255,255,255,0.04)" }}
                    contentStyle={{
                      background: "#1a1d24",
                      border: "1px solid #2e3340",
                      borderRadius: 8,
                      fontSize: 12,
                      color: "#e2e4e9",
                    }}
                    formatter={(v: number) => [format(v), ""]}
                    labelStyle={{ color: "#9aa2b1", fontSize: 10 }}
                  />
                  <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                    {data.map((entry, i) => (
                      <Cell key={i} fill={entry.color} fillOpacity={0.85} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          );
        })}
      </div>

      {/* Legenda */}
      <div className="mt-4 flex flex-wrap gap-4">
        {[
          { label: labelA, color: colorA },
          { label: labelB, color: colorB },
        ].map(({ label, color }) => (
          <span key={label} className="flex items-center gap-1.5 text-[11px] text-faint">
            <span className="h-2.5 w-4 rounded-sm inline-block" style={{ background: color }} />
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

// ─── Seletor de governo ───────────────────────────────────────────────────────

function GovSelector({
  label,
  govs,
  value,
  onChange,
  excludeId,
}: {
  label: string;
  govs: GovernmentRecord[];
  value: string;
  onChange: (id: string) => void;
  excludeId: string;
}) {
  return (
    <div className="flex-1 min-w-0">
      <label className="block text-[10px] uppercase tracking-wider text-faint mb-1.5">
        {label}
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-lg border border-line bg-ink/60 px-3 py-2.5 text-sm text-text outline-none focus:border-gold/50 transition appearance-none cursor-pointer"
      >
        {govs.map((g) => (
          <option
            key={g.id}
            value={g.id}
            disabled={g.id === excludeId}
            className="bg-surface"
          >
            {g.number}º Gov — {g.pm} ({g.parties.join(", ")}){" "}
            {g.endDate ? g.startDate.slice(0, 4) : `${g.startDate.slice(0, 4)}–hoje`}
          </option>
        ))}
      </select>
    </div>
  );
}

// ─── Página principal ─────────────────────────────────────────────────────────

export function ComparadorPage() {
  const [govs, setGovs] = useState<GovernmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selectedA, setSelectedA] = useState<string>("");
  const [selectedB, setSelectedB] = useState<string>("");

  // ── Carrega lista de governos ────────────────────────────────────────────────
  useEffect(() => {
    setLoading(true);
    setError(false);
    apiFetch<GovernmentRecord[]>("/power/governments")
      .then((d) => {
        if (Array.isArray(d) && d.length > 0) {
          // Ordena por número de governo decrescente (mais recente primeiro)
          const sorted = [...d].sort((a, b) => b.number - a.number);
          setGovs(sorted);
          // Default: os dois mais recentes
          setSelectedA(sorted[0]?.id ?? "");
          setSelectedB(sorted[1]?.id ?? "");
        } else {
          setError(true);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const govA = useMemo(() => govs.find((g) => g.id === selectedA), [govs, selectedA]);
  const govB = useMemo(() => govs.find((g) => g.id === selectedB), [govs, selectedB]);

  const colorA = useMemo(() => (govA ? govAccentColor(govA.parties) : "#d8a64a"), [govA]);
  const colorB = useMemo(() => (govB ? govAccentColor(govB.parties) : "#6ea8fe"), [govB]);

  // Métricas calculadas
  const statsA = useMemo(() => {
    if (!govA) return null;
    const days = calcDays(govA.startDate, govA.endDate);
    return { days, spendingPerDay: govA.totalSpending / days };
  }, [govA]);

  const statsB = useMemo(() => {
    if (!govB) return null;
    const days = calcDays(govB.startDate, govB.endDate);
    return { days, spendingPerDay: govB.totalSpending / days };
  }, [govB]);

  // Quem ganha em cada métrica
  const winsA = useMemo<Set<"spending" | "contracts" | "signals" | "perday">>(() => {
    if (!govA || !govB || !statsA || !statsB) return new Set();
    const s = new Set<"spending" | "contracts" | "signals" | "perday">();
    if (govA.totalSpending > govB.totalSpending) s.add("spending");
    if (govA.contractCount > govB.contractCount) s.add("contracts");
    if (govA.signalCount > govB.signalCount) s.add("signals");
    if (statsA.spendingPerDay > statsB.spendingPerDay) s.add("perday");
    return s;
  }, [govA, govB, statsA, statsB]);

  const winsB = useMemo<Set<"spending" | "contracts" | "signals" | "perday">>(() => {
    if (!govA || !govB || !statsA || !statsB) return new Set();
    const s = new Set<"spending" | "contracts" | "signals" | "perday">();
    if (govB.totalSpending > govA.totalSpending) s.add("spending");
    if (govB.contractCount > govA.contractCount) s.add("contracts");
    if (govB.signalCount > govA.signalCount) s.add("signals");
    if (statsB.spendingPerDay > statsA.spendingPerDay) s.add("perday");
    return s;
  }, [govA, govB, statsA, statsB]);

  const canCompare = govA && govB && govA.id !== govB.id && statsA && statsB;

  return (
    <div className="min-h-screen">
      <Header />

      <div className="mx-auto max-w-5xl px-6 py-8 lg:px-8 space-y-6">

        {/* Cabeçalho */}
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">
            Comparador de Governos
          </h1>
          <p className="mt-1 text-sm text-muted">
            Escolhe dois mandatos e compara métricas de despesa pública, contratos e sinais de alerta —{" "}
            <span className="text-gold">lado a lado</span>.
          </p>
        </div>

        {/* ─── Estado loading ───────────────────────────────────────────────── */}
        {loading && (
          <div className="space-y-4">
            <div className="h-12 rounded-xl border border-line bg-surface/70 animate-pulse" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="rounded-xl border border-line bg-surface/70 p-5 animate-pulse space-y-3"
                >
                  <div className="h-3 w-1/3 rounded bg-line" />
                  <div className="h-5 w-2/3 rounded bg-line" />
                  <div className="h-3 w-1/2 rounded bg-line" />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ─── Estado erro ──────────────────────────────────────────────────── */}
        {!loading && error && (
          <div className="rounded-xl border border-line bg-surface/70 px-5 py-10 text-center">
            <p className="text-sm text-muted">
              Não foi possível carregar a lista de governos.
            </p>
            <p className="mt-1 text-xs text-faint">
              Endpoint: <span className="font-mono">/api/power/governments</span>
            </p>
          </div>
        )}

        {/* ─── Conteúdo principal ───────────────────────────────────────────── */}
        {!loading && !error && govs.length > 0 && (
          <>
            {/* Seletores */}
            <div className="rounded-xl border border-line bg-surface/70 p-5">
              <div className="text-[11px] uppercase tracking-wider text-faint mb-4">
                Seleciona dois governos para comparar
              </div>
              <div className="flex flex-col sm:flex-row gap-4 items-end">
                <GovSelector
                  label="Governo A"
                  govs={govs}
                  value={selectedA}
                  onChange={setSelectedA}
                  excludeId={selectedB}
                />
                <div
                  className="hidden sm:flex shrink-0 items-center justify-center h-10 w-10 rounded-full border border-line text-faint text-sm font-medium"
                >
                  vs
                </div>
                <GovSelector
                  label="Governo B"
                  govs={govs}
                  value={selectedB}
                  onChange={setSelectedB}
                  excludeId={selectedA}
                />
              </div>

              {/* Aviso se o mesmo governo estiver selecionado */}
              {selectedA === selectedB && selectedA !== "" && (
                <p className="mt-3 text-xs text-amber-400/80">
                  Seleciona dois governos diferentes para comparar.
                </p>
              )}
            </div>

            {/* Comparação lado a lado */}
            {canCompare && (
              <>
                {/* Cards de governo */}
                <div className="flex flex-col sm:flex-row gap-4">
                  <GovCard
                    stats={{
                      gov: govA,
                      days: statsA.days,
                      spendingPerDay: statsA.spendingPerDay,
                      side: "A",
                      accentColor: colorA,
                      wins: winsA,
                    }}
                  />
                  <GovCard
                    stats={{
                      gov: govB,
                      days: statsB.days,
                      spendingPerDay: statsB.spendingPerDay,
                      side: "B",
                      accentColor: colorB,
                      wins: winsB,
                    }}
                  />
                </div>

                {/* Barras comparativas */}
                <CompareCharts
                  govA={govA}
                  govB={govB}
                  colorA={colorA}
                  colorB={colorB}
                />

                {/* Nota metodológica */}
                <div className="rounded-xl border border-line bg-surface/70 px-5 py-4">
                  <p className="text-[11px] text-faint leading-relaxed">
                    <span className="text-text font-medium">Nota metodológica:</span>{" "}
                    a despesa reflete contratos publicados em bases de dados públicas
                    durante o período do mandato; pode não cobrir a totalidade da despesa
                    pública. A duração do mandato em curso é calculada até hoje.
                    Comparações são indicativas — contextos económicos e sociais diferem entre governos.
                  </p>
                </div>
              </>
            )}

            {/* Vazio: sem dois governos distintos selecionados */}
            {!canCompare && selectedA !== selectedB && govs.length > 0 && (
              <div className="rounded-xl border border-line bg-surface/70 px-5 py-10 text-center">
                <p className="text-sm text-muted">
                  Seleciona dois governos distintos para iniciar a comparação.
                </p>
              </div>
            )}
          </>
        )}

        {/* Rodapé */}
        <p className="text-center text-[11px] text-faint leading-relaxed pt-2">
          Indício, não veredicto. Dados de fontes públicas; números sujeitos a revisão.
          Mountain — plataforma cívica anti-corrupção PT.
        </p>
      </div>
    </div>
  );
}
