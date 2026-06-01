import { useEffect, useState } from "react";
import { Filters, emptyFilters, type FilterState } from "../components/Filters";
import { ContractTable } from "../components/ContractTable";
import { ProcedureChart } from "../components/ProcedureChart";
import { searchContracts, getStats } from "../api";
import type { Contract, ProcedureStat } from "../types";

export function SearchPage() {
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const [rows, setRows] = useState<Contract[]>([]);
  const [total, setTotal] = useState(0);
  const [stats, setStats] = useState<ProcedureStat[]>([]);
  const [loading, setLoading] = useState(false);

  async function run() {
    setLoading(true);
    try {
      const [res, st] = await Promise.all([searchContracts(filters), getStats(filters)]);
      setRows(res.items); setTotal(res.total); setStats(st);
    } finally { setLoading(false); }
  }
  useEffect(() => { run(); /* eslint-disable-next-line */ }, []);

  return (
    <main style={{ fontFamily: "system-ui", padding: 24, maxWidth: 1100, margin: "0 auto" }}>
      <h1>Contratos públicos</h1>
      <Filters value={filters} onChange={setFilters} onSubmit={run} />
      <p>{loading ? "A carregar…" : `${total} resultado(s)`}</p>
      <ProcedureChart data={stats} />
      <ContractTable rows={rows} />
    </main>
  );
}
