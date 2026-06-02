/**
 * HazardHeatStrip — mini-cards de catástrofes + gráfico de tendência + ranking regional.
 * Consome:
 *   /hazards/historic   → eventos históricos
 *   /hazards/trend      → tendência por ano
 *   /hazards/ranking    → ranking regional
 */

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import { ChartTooltip } from "./ChartTooltip";

// ─── Tipos locais ────────────────────────────────────────────────────────────

export interface HazardEvent {
  id: string;
  type: string;
  title: string;
  description: string;
  occurredAt: string;
  region: string;
  metricValue: number | null;
  metricUnit: string | null;
}

export interface HazardTrendPoint {
  year: number;
  count: number;
  metricSum: number;
}

export interface HazardRankItem {
  region: string;
  count: number;
  metricSum: number;
}

interface Props {
  year: number;
  events: HazardEvent[];
  trend: HazardTrendPoint[];
  ranking: HazardRankItem[];
  loading: boolean;
}

const TYPE_COLOR: Record<string, string> = {
  "incêndio": "#e5575b",
  cheia: "#6ea8fe",
  sismo: "#d8a64a",
  tempestade: "#4ec5b8",
  seca: "#caa46a",
  tsunami: "#6ea8fe",
  "vulcão": "#e5575b",
};

function typeColor(t: string) {
  return TYPE_COLOR[t] ?? "#9aa2b1";
}

function formatOccurredAt(iso: string | null): string {
  if (!iso) return "—";
  return iso.slice(0, 10).split("-").reverse().join("/");
}

// Distância em anos para determinar se o evento está "próximo" do ano escolhido
function yearOf(iso: string | null): number | null {
  if (!iso) return null;
  return parseInt(iso.slice(0, 4), 10);
}

export function HazardHeatStrip({ year, events, trend, ranking, loading }: Props) {
  if (loading) {
    return (
      <div className="rounded-xl border border-line bg-surface/70 p-5">
        <div className="text-[11px] uppercase tracking-wider text-faint mb-2">Catástrofes &amp; riscos</div>
        <p className="text-sm text-muted animate-pulse">A carregar dados de catástrofes…</p>
      </div>
    );
  }

  // Eventos próximos do ano (±5 anos) ou do mesmo ano
  const nearby = events
    .filter((e) => {
      const y = yearOf(e.occurredAt);
      return y !== null && Math.abs(y - year) <= 5;
    })
    .sort((a, b) => {
      const ya = yearOf(a.occurredAt) ?? 0;
      const yb = yearOf(b.occurredAt) ?? 0;
      return Math.abs(ya - year) - Math.abs(yb - year);
    })
    .slice(0, 6);

  // Dados de tendência filtrados até ao ano selecionado
  const trendData = trend
    .filter((t) => t.year <= year)
    .slice(-20);

  return (
    <div className="rounded-xl border border-line bg-surface/70 p-5 space-y-5">
      <div className="text-[11px] uppercase tracking-wider text-faint">Catástrofes &amp; riscos naturais</div>

      {/* Eventos próximos do ano */}
      {nearby.length > 0 ? (
        <div>
          <div className="text-[10px] uppercase tracking-wider text-faint mb-2">
            Eventos próximos de {year} (±5 anos)
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {nearby.map((e) => {
              const color = typeColor(e.type);
              const ey = yearOf(e.occurredAt);
              const isExact = ey === year;
              return (
                <div
                  key={e.id}
                  className="rounded-lg border p-3"
                  style={{
                    borderColor: isExact ? color + "88" : "#262c38",
                    background: isExact ? color + "11" : "transparent",
                  }}
                >
                  <div className="flex items-center gap-1.5 mb-1">
                    <span
                      className="rounded border px-1.5 py-0.5 text-[9px] uppercase tracking-wider"
                      style={{ borderColor: color + "55", color }}
                    >
                      {e.type}
                    </span>
                    <span className="font-mono text-[10px] text-faint">{formatOccurredAt(e.occurredAt)}</span>
                    {isExact && (
                      <span className="rounded bg-gold/20 px-1 text-[9px] text-gold">este ano</span>
                    )}
                  </div>
                  <div className="text-xs text-text font-medium leading-snug">{e.title}</div>
                  {e.description && (
                    <div className="mt-0.5 text-[10px] text-muted line-clamp-2">{e.description}</div>
                  )}
                  {e.metricValue != null && (
                    <div className="mt-1 font-mono text-[10px] text-faint tnum">
                      {e.metricValue.toLocaleString("pt-PT")} {e.metricUnit}
                    </div>
                  )}
                  {e.region && (
                    <div className="mt-0.5 text-[10px] text-faint">{e.region}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted">Sem catástrofes registadas próximo de {year}.</p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Tendência histórica */}
        {trendData.length > 1 && (
          <div>
            <div className="text-[10px] uppercase tracking-wider text-faint mb-2">Tendência de ocorrências por ano</div>
            <div style={{ height: 120 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trendData} margin={{ top: 2, right: 4, left: -24, bottom: 0 }}>
                  <XAxis
                    dataKey="year"
                    tick={{ fill: "#5f6675", fontSize: 9 }}
                    tickLine={false}
                    axisLine={{ stroke: "#262c38" }}
                    interval="preserveStartEnd"
                  />
                  <YAxis
                    tick={{ fill: "#5f6675", fontSize: 9 }}
                    tickLine={false}
                    axisLine={false}
                    allowDecimals={false}
                    width={28}
                  />
                  <Tooltip cursor={{ fill: "rgba(255,255,255,0.03)" }} content={<ChartTooltip />} />
                  <Bar
                    dataKey="count"
                    name="ocorrências"
                    fill="#e5575b"
                    radius={[2, 2, 0, 0]}
                    maxBarSize={16}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Ranking regional */}
        {ranking.length > 0 && (
          <div>
            <div className="text-[10px] uppercase tracking-wider text-faint mb-2">Regiões mais afetadas</div>
            <div className="space-y-1.5">
              {ranking.slice(0, 6).map((r, i) => {
                const max = ranking[0]?.count ?? 1;
                return (
                  <div key={r.region} className="flex items-center gap-2">
                    <span className="w-4 shrink-0 text-[10px] text-faint tnum">{i + 1}</span>
                    <span className="w-24 shrink-0 truncate text-[11px] text-muted">{r.region}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-2">
                      <span
                        className="block h-full rounded-full"
                        style={{ width: `${(r.count / max) * 100}%`, background: "#e5575b" }}
                      />
                    </span>
                    <span className="w-8 shrink-0 text-right font-mono text-[10px] text-faint tnum">{r.count}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {events.length === 0 && trend.length === 0 && ranking.length === 0 && (
        <p className="text-xs text-muted">Sem dados de catástrofes disponíveis de momento.</p>
      )}
    </div>
  );
}
