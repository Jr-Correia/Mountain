import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import type { ProcedureStat } from "../types";

export function ProcedureChart({ data }: { data: ProcedureStat[] }) {
  if (!data.length) return null;
  return (
    <div style={{ width: "100%", height: 240 }}>
      <ResponsiveContainer>
        <BarChart data={data}>
          <XAxis dataKey="procedure_type" /><YAxis allowDecimals={false} /><Tooltip />
          <Bar dataKey="count" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
