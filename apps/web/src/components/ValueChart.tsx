import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import type { ProcedureStat } from "../types";
import { eur } from "../format";
import { ChartTooltip } from "./ChartTooltip";

const COLORS = ["#d8a64a", "#4ec5b8", "#6ea8fe", "#9aa2b1"];

export function ValueChart({ data }: { data: ProcedureStat[] }) {
  const d = data.filter((s) => s.total_value > 0);
  if (!d.length) return <div className="flex h-[240px] items-center justify-center text-sm text-faint">Sem dados</div>;
  const total = d.reduce((a, s) => a + s.total_value, 0);
  return (
    <div>
      <div className="relative" style={{ width: "100%", height: 200 }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie data={d} dataKey="total_value" nameKey="procedure_type" innerRadius={58} outerRadius={86} paddingAngle={2} stroke="none">
              {d.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
            </Pie>
            <Tooltip content={<ChartTooltip formatter={(v: number) => eur(v)} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-[10px] uppercase tracking-wider text-faint">Total</span>
          <span className="font-mono text-base text-text tnum">{eur(total)}</span>
        </div>
      </div>
      <ul className="mt-3 space-y-1">
        {d.map((s, i) => (
          <li key={s.procedure_type} className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 text-muted">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
              {s.procedure_type}
            </span>
            <span className="font-mono text-faint tnum">{eur(s.total_value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
