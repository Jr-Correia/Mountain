import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";
import type { ProcedureStat } from "../types";
import { ChartTooltip } from "./ChartTooltip";

const COLORS = ["#d8a64a", "#4ec5b8", "#6ea8fe", "#9aa2b1"];

export function ProcedureChart({ data }: { data: ProcedureStat[] }) {
  if (!data.length) return <div className="flex h-[240px] items-center justify-center text-sm text-faint">Sem dados</div>;
  return (
    <div style={{ width: "100%", height: 240 }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <XAxis dataKey="procedure_type" tick={{ fill: "#9aa2b1", fontSize: 11 }} tickLine={false} axisLine={{ stroke: "#262c38" }} interval={0} height={40} />
          <YAxis allowDecimals={false} tick={{ fill: "#5f6675", fontSize: 11 }} tickLine={false} axisLine={false} width={36} />
          <Tooltip cursor={{ fill: "rgba(255,255,255,0.03)" }} content={<ChartTooltip />} />
          <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={56}>
            {data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
