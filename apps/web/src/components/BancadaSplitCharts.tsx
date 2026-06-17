import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import type { CountrySerie } from "../types";
import { num } from "../format";

function fmtCompact(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(0)}k`;
  return String(Math.round(v * 100) / 100);
}

export function BancadaSplitCharts({
  series,
  colors,
}: {
  series: CountrySerie[];
  /** @deprecated split charts read `series[].points` directly */
  aligned?: { year: number; [key: string]: number | null }[];
  colors: string[];
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {series.map((s, i) => {
        const rows = s.points.map((p) => ({ year: p.year, value: p.value }));
        return (
          <div key={s.id} className="rounded border border-line/50 bg-ink/20 p-2">
            <div className="mb-1 truncate text-xs font-medium" style={{ color: colors[i % colors.length] }}>
              {s.label}
              {s.unit ? <span className="text-faint"> · {s.unit}</span> : null}
            </div>
            <div style={{ width: "100%", height: 160 }}>
              <ResponsiveContainer>
                <LineChart data={rows} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke="#262c38" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="year" tick={{ fill: "#6a7180", fontSize: 9 }} stroke="#262c38" />
                  <YAxis tick={{ fill: "#6a7180", fontSize: 9 }} stroke="#262c38" width={44} tickFormatter={fmtCompact} />
                  <Tooltip
                    contentStyle={{ background: "#14181f", border: "1px solid #262c38", borderRadius: 8, fontSize: 11 }}
                    formatter={(v: number) => [num(v), s.label.slice(0, 30)]}
                  />
                  <Line type="monotone" dataKey="value" stroke={colors[i % colors.length]} strokeWidth={2}
                    dot={rows.length <= 2} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        );
      })}
    </div>
  );
}
