import { useEffect, useState } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine } from "recharts";
import { Header } from "../components/Header";
import { ChartCard } from "../components/ChartCard";
import { ChartTooltip } from "../components/ChartTooltip";
import { getSociety, getForecast } from "../api";
import { eur, num } from "../format";
import type { MunicipalityImpact, ForecastPoint } from "../types";

const tensionColor = (t: number) => (t >= 66 ? "#e5575b" : t >= 33 ? "#d8a64a" : "#4ec5b8");

function MunicipalityCard({ m }: { m: MunicipalityImpact }) {
  const color = tensionColor(m.tensionIndex);
  return (
    <div className="rounded-xl border border-line bg-surface/70 p-5">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="font-display text-lg font-semibold text-text">{m.name}</h3>
          <div className="text-xs text-faint">{m.region ?? "—"} · {num(m.population)} hab.</div>
        </div>
        <div className="text-right">
          <div className="font-mono text-2xl font-medium tnum" style={{ color }}>{m.tensionIndex}</div>
          <div className="text-[10px] uppercase tracking-wider text-faint">índice de tensão</div>
        </div>
      </div>
      {(() => {
        const b = (m as any).breakdown as { socioeconomic: number; opacity: number; signals: number } | undefined;
        const segs = b ? [
          { k: "socioeconómico", v: b.socioeconomic, c: "#4ec5b8" },
          { k: "opacidade", v: b.opacity, c: "#d8a64a" },
          { k: "sinais", v: b.signals, c: "#e5575b" },
        ] : null;
        return (
          <div className="mt-3">
            <div className="flex h-1.5 overflow-hidden rounded-full bg-ink-2">
              {segs
                ? segs.map((s) => (s.v > 0 ? <div key={s.k} style={{ width: `${s.v}%`, background: s.c }} /> : null))
                : <div className="h-full rounded-full" style={{ width: `${m.tensionIndex}%`, background: color }} />}
            </div>
            {segs && (
              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-faint">
                {segs.map((s) => (
                  <span key={s.k} className="flex items-center gap-1">
                    <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: s.c }} />{s.k} {s.v}
                  </span>
                ))}
              </div>
            )}
          </div>
        );
      })()}
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <Metric k="Gasto / habitante" v={eur(m.perCapita)} accent />
        <Metric k="Gasto total" v={eur(m.totalSpending)} />
        <Metric k="Desemprego" v={`${m.unemployment.toFixed(1)}%`} />
        <Metric k="Via ajuste direto" v={`${Math.round(m.ajusteShare * 100)}%`} />
        <Metric k="Sinais" v={String(m.signalCount)} />
        <Metric k="Contratos" v={String(m.contractCount)} />
      </dl>
    </div>
  );
}
function Metric({ k, v, accent }: { k: string; v: string; accent?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <dt className="text-faint">{k}</dt>
      <dd className={`font-mono tnum ${accent ? "text-gold" : "text-text"}`}>{v}</dd>
    </div>
  );
}

function ForecastChart({ data }: { data: ForecastPoint[] }) {
  if (data.length < 2) return <div className="flex h-[240px] items-center justify-center text-sm text-faint">Dados insuficientes para previsão</div>;
  const firstForecast = data.find((p) => p.kind === "forecast")?.month;
  const merged = data.map((p, i) => {
    const isBoundary = data[i - 1]?.kind === "history" && p.kind === "forecast";
    return {
      month: p.month,
      history: p.kind === "history" ? p.value : isBoundary ? p.value : null,
      forecast: p.kind === "forecast" || (data[i + 1]?.kind === "forecast" && p.kind === "history") ? p.value : null,
    };
  });
  return (
    <div style={{ width: "100%", height: 260 }}>
      <ResponsiveContainer>
        <LineChart data={merged} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
          <XAxis dataKey="month" tick={{ fill: "#9aa2b1", fontSize: 11 }} tickLine={false} axisLine={{ stroke: "#262c38" }} />
          <YAxis tick={{ fill: "#5f6675", fontSize: 11 }} tickLine={false} axisLine={false} width={52}
            tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
          <Tooltip content={<ChartTooltip formatter={(v: number) => eur(v)} />} />
          {firstForecast && <ReferenceLine x={firstForecast} stroke="#262c38" strokeDasharray="3 3" />}
          <Line type="monotone" dataKey="history" stroke="#d8a64a" strokeWidth={2} dot={false} connectNulls name="histórico" />
          <Line type="monotone" dataKey="forecast" stroke="#4ec5b8" strokeWidth={2} strokeDasharray="5 4" dot={false} connectNulls name="previsão" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SocietyPage() {
  const [munis, setMunis] = useState<MunicipalityImpact[]>([]);
  const [forecast, setForecast] = useState<ForecastPoint[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    Promise.all([getSociety(), getForecast()]).then(([m, f]) => { setMunis(m); setForecast(f); setLoading(false); });
  }, []);

  return (
    <div className="min-h-screen">
      <Header right={<span className="font-mono text-xs tnum">{loading ? "…" : `${munis.length} municípios`}</span>} />
      <div className="mx-auto max-w-5xl px-6 py-8 lg:px-8">
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">Sociedade &amp; Impacto</h1>
          <p className="mt-1 text-sm text-muted">
            Impacto da contratação na população e tensão social — <span className="text-gold">agregado e experimental, pistas não veredictos</span>.
          </p>
        </div>

        <div className="mt-6">
          <ChartCard title="Gasto público — tendência e previsão (experimental)">
            {loading ? <div className="h-[240px]" /> : <ForecastChart data={forecast} />}
          </ChartCard>
        </div>

        <h2 className="mt-8 mb-3 font-display text-xl font-semibold text-text">Municípios por tensão</h2>
        {loading ? (
          <p className="text-sm text-muted">A cruzar dados socioeconómicos…</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {munis.map((m) => <MunicipalityCard key={m.name} m={m} />)}
          </div>
        )}
      </div>
    </div>
  );
}
