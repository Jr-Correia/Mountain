import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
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
  const [sp] = useSearchParams();
  const initial: FilterState = {
    ...emptyFilters,
    q: sp.get("q") ?? "",
    authority: sp.get("authority") ?? "",
    contractor: sp.get("contractor") ?? "",
    procedure: sp.get("procedure") ?? "",
  };
  const [filters, setFilters] = useState<FilterState>(initial);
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
  useEffect(() => { run(initial); /* eslint-disable-next-line */ }, []);

  function apply(next: FilterState) { setFilters(next); run(next); }
  function clear() { apply(emptyFilters); }

  return (
    <div className="min-h-screen">
      <Header right={<span className="font-mono text-xs tnum">{loading ? "…" : `${num(total)} contratos`}</span>} />
      <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-8 px-6 py-8 lg:grid-cols-[300px_1fr] lg:px-8">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Filters value={filters} onChange={setFilters} onSubmit={() => run()} onClear={clear} onApply={apply} />
        </aside>
        <section className="space-y-6">
          <div className="rise">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-text">Explorar contratos</h1>
            <p className="mt-1 text-sm text-muted">Filtra, cruza e investiga os contratos públicos.</p>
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
