import type { ProcedureStat } from "../types";
import { eur, num } from "../format";

export function KpiCards({ total, stats }: { total: number; stats: ProcedureStat[] }) {
  const totalValue = stats.reduce((a, s) => a + (s.total_value || 0), 0);
  const ajustes = stats.find((s) => s.procedure_type.toLowerCase().includes("ajuste"))?.count ?? 0;
  const avg = total > 0 ? totalValue / total : 0;
  const cards = [
    { label: "Contratos", value: num(total), sub: "no filtro atual" },
    { label: "Valor total", value: eur(totalValue), sub: "soma adjudicada" },
    { label: "Ajustes diretos", value: num(ajustes), sub: total ? `${Math.round((ajustes / total) * 100)}% do total` : "—" },
    { label: "Valor médio", value: eur(avg), sub: "por contrato" },
  ];
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {cards.map((c, i) => (
        <div
          key={c.label}
          className="rise rounded-xl border border-line bg-surface/70 p-4 transition hover:border-gold/40"
          style={{ animationDelay: `${i * 60}ms` }}
        >
          <div className="text-[11px] uppercase tracking-wider text-faint">{c.label}</div>
          <div className="mt-2 font-mono text-2xl font-medium text-text tnum">{c.value}</div>
          <div className="mt-1 text-xs text-muted">{c.sub}</div>
        </div>
      ))}
    </div>
  );
}
