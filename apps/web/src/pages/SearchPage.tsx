import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Filters, emptyFilters, type FilterState } from "../components/Filters";
import { ContractTable } from "../components/ContractTable";
import { Panel, PageHead, Kpi } from "../components/system/Panel";
import { HBar } from "../components/system/charts";
import { searchContracts, getStats } from "../api";
import { eur, num } from "../format";
import type { Contract, ProcedureStat } from "../types";

const SIZE = 50;

export function SearchPage() {
  const [sp] = useSearchParams();
  const initial: FilterState = {
    ...emptyFilters,
    q: sp.get("q") ?? "", authority: sp.get("authority") ?? "", contractor: sp.get("contractor") ?? "", procedure: sp.get("procedure") ?? "",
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
  function goto(p: number) { setPage(p); run(filters, p); }

  const from = total === 0 ? 0 : page * SIZE + 1;
  const to = Math.min((page + 1) * SIZE, total);
  const maxCount = Math.max(1, ...stats.map((s) => s.count));
  const totalValue = stats.reduce((a, s) => a + (s.total_value || 0), 0);

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Investigar / Explorar" title="Explorar contratos"
        desc="Filtra, cruza e investiga os contratos públicos."
        right={<span className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{loading ? "…" : `${num(total)} contratos`}</span>} />

      <div className="grid" style={{ gridTemplateColumns: "300px 1fr", gap: 12, alignItems: "start" }}>
        <Panel title="Filtros" bodyStyle={{ padding: 12 }}>
          <Filters value={filters} onChange={setFilters} onSubmit={() => apply(filters)} onClear={clear} onApply={apply} />
        </Panel>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="kpis">
            <Kpi accent k="Contratos" v={loading ? "…" : num(total)} />
            <Kpi k="Valor (filtro)" v={loading ? "…" : eur(totalValue)} />
            <Kpi k="Procedimentos" v={loading ? "…" : num(stats.length)} />
          </div>
          <Panel title="Por procedimento" bodyStyle={{ padding: 12 }}>
            {stats.length === 0 ? <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{loading ? "a analisar…" : "Sem dados."}</div>
              : stats.map((s) => <HBar key={s.procedure_type} lab={s.procedure_type} val={s.count} pct={s.count / maxCount} fmt={num} color={s.procedure_type.toLowerCase().includes("ajuste") ? "var(--watch)" : "var(--accent)"} />)}
          </Panel>
          <Panel title={`Resultados · ${total === 0 ? 0 : `${num(from)}–${num(to)} de ${num(total)}`}`} bodyStyle={{ padding: 0 }}
            right={total > SIZE ? <span style={{ display: "flex", gap: 6 }}>
              <button className="kbtn" disabled={page === 0 || loading} onClick={() => goto(page - 1)}>← ANT.</button>
              <button className="kbtn" disabled={to >= total || loading} onClick={() => goto(page + 1)}>SEG. →</button>
            </span> : undefined}>
            <div style={{ padding: 8 }}><ContractTable rows={rows} /></div>
          </Panel>
        </div>
      </div>
    </div></div>
  );
}
