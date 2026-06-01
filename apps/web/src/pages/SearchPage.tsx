import { useEffect, useState } from "react";
import { Filters, emptyFilters, type FilterState } from "../components/Filters";
import { ContractTable } from "../components/ContractTable";
import { ProcedureChart } from "../components/ProcedureChart";
import { ValueChart } from "../components/ValueChart";
import { KpiCards } from "../components/KpiCards";
import { ChartCard } from "../components/ChartCard";
import { Header } from "../components/Header";
import { searchContracts, getStats } from "../api";
import { num } from "../format";
import type { Contract, ProcedureStat } from "../types";

export function SearchPage() {
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const [rows, setRows] = useState<Contract[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<ProcedureStat[]>([]);
  const [loading, setLoading] = useState(true);

  async function run(f: FilterState = filters) {
    setLoading(true);
    try {
      const [res, st] = await Promise.all([searchContracts(f), getStats(f)]);
      setRows(res.items); setTotal(res.total); setStats(st);
    } finally { setLoading(false); }
  }
  useEffect(() => { run(emptyFilters); /* eslint-disable-next-line */ }, []);

  function clear() { setFilters(emptyFilters); run(emptyFilters); }

  return (
    <div className="min-h-screen">
      <Header right={<span className="font-mono text-xs tnum">{loading ? "…" : `${num(total)} contratos`}</span>} />
      <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-8 px-6 py-8 lg:grid-cols-[300px_1fr] lg:px-8">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Filters value={filters} onChange={setFilters} onSubmit={() => run()} onClear={clear} />
        </aside>
        <section className="space-y-6">
          <div className="rise">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-text">Contratação pública</h1>
            <p className="mt-1 text-sm text-muted">Pistas de análise sobre contratos públicos — filtra, cruza, investiga.</p>
          </div>
          <KpiCards total={total} stats={stats} />
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <ChartCard title="Contratos por procedimento"><ProcedureChart data={stats} /></ChartCard>
            <ChartCard title="Valor por procedimento"><ValueChart data={stats} /></ChartCard>
          </div>
          <div>
            <div className="mb-3 flex items-baseline justify-between">
              <h2 className="font-display text-xl font-semibold text-text">Resultados</h2>
              <span className="font-mono text-xs text-faint tnum">{loading ? "a analisar…" : `${num(total)} encontrados`}</span>
            </div>
            <ContractTable rows={rows} />
          </div>
        </section>
      </div>
    </div>
  );
}
