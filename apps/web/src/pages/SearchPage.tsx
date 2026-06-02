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

const SIZE = 50;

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
  const [page, setPage] = useState(0);

  async function run(f: FilterState = filters, p = page) {
    setLoading(true);
    try {
      const params = { ...f, limit: String(SIZE), offset: String(p * SIZE) };
      const [res, st] = await Promise.all([searchContracts(params), getStats(f)]);
      setRows(res.items); setTotal(res.total); setStats(st);
    } finally { setLoading(false); }
  }
  useEffect(() => { run(initial, 0); /* eslint-disable-next-line */ }, []);

  function apply(next: FilterState) { setFilters(next); setPage(0); run(next, 0); }
  function clear() { apply(emptyFilters); }
  function goto(p: number) { setPage(p); run(filters, p); window.scrollTo({ top: 0, behavior: "smooth" }); }

  const from = total === 0 ? 0 : page * SIZE + 1;
  const to = Math.min((page + 1) * SIZE, total);

  return (
    <div className="min-h-screen">
      <Header right={<span className="font-mono text-xs tnum">{loading ? "…" : `${num(total)} contratos`}</span>} />
      <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-8 px-6 py-8 lg:grid-cols-[300px_1fr] lg:px-8">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Filters value={filters} onChange={setFilters} onSubmit={() => apply(filters)} onClear={clear} onApply={apply} />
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
              <span className="font-mono text-xs text-faint tnum">
                {loading ? "a analisar…" : total === 0 ? "0 encontrados" : `${num(from)}–${num(to)} de ${num(total)}`}
              </span>
            </div>
            <ContractTable rows={rows} />
            {total > SIZE && (
              <div className="mt-4 flex items-center justify-between">
                <span className="text-xs text-faint">Página {page + 1} de {num(Math.ceil(total / SIZE))}</span>
                <div className="flex gap-2">
                  <button disabled={page === 0 || loading} onClick={() => goto(page - 1)}
                    className="rounded-md border border-line px-3 py-1.5 text-sm text-muted transition enabled:hover:border-gold/40 enabled:hover:text-text disabled:opacity-40">
                    ← anterior
                  </button>
                  <button disabled={to >= total || loading} onClick={() => goto(page + 1)}
                    className="rounded-md border border-line px-3 py-1.5 text-sm text-muted transition enabled:hover:border-gold/40 enabled:hover:text-text disabled:opacity-40">
                    seguinte →
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
