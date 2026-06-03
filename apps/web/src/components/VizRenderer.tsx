import type { AskViz } from "../api";

function Bars({ data }: { data: any[] }) {
  if (!data?.length) return <p className="text-sm text-muted">Sem dados.</p>;
  const sample = data[0];
  const keys = Object.keys(sample);
  // A ordem das chaves NÃO é fiável (o jsonb do Postgres reordena alfabeticamente).
  // Identifica a coluna de valor pelo TIPO (numérica) e o rótulo pela outra chave.
  const valueKey = keys.find((k) => typeof sample[k] === "number") ?? keys[keys.length - 1];
  const labelKey = keys.find((k) => k !== valueKey) ?? keys[0];
  const max = Math.max(1, ...data.map((d) => Number(d[valueKey]) || 0));
  return (
    <div className="space-y-1">
      {data.map((d, i) => (
        <div key={i} className="flex items-center gap-2 text-sm">
          <div className="w-40 truncate text-muted">{String(d[labelKey])}</div>
          <div className="h-4 rounded bg-accent/70" style={{ width: `${(Number(d[valueKey]) / max) * 100}%` }} />
          <div className="tabular-nums text-xs">{Number(d[valueKey]).toLocaleString("pt-PT")}</div>
        </div>
      ))}
    </div>
  );
}

function Kpi({ data }: { data: any }) {
  const entries = data && typeof data === "object" ? Object.entries(data) : [];
  return (
    <div className="flex flex-wrap gap-4">
      {entries.map(([k, v]) => (
        <div key={k} className="rounded-lg bg-white/5 px-4 py-3">
          <div className="text-xs uppercase text-muted">{k}</div>
          <div className="text-lg font-semibold">{v == null ? "—" : String(v)}</div>
        </div>
      ))}
    </div>
  );
}

function Table({ data }: { data: any[] }) {
  if (!data?.length) return <p className="text-sm text-muted">Sem dados.</p>;
  const cols = Object.keys(data[0]);
  return (
    <table className="w-full text-sm">
      <thead><tr>{cols.map((c) => <th key={c} className="px-2 py-1 text-left text-muted">{c}</th>)}</tr></thead>
      <tbody>{data.map((row, i) => <tr key={i} className="border-t border-white/5">{cols.map((c) => <td key={c} className="px-2 py-1">{String(row[c])}</td>)}</tr>)}</tbody>
    </table>
  );
}

export function VizRenderer({ viz }: { viz: AskViz }) {
  if (viz.kind === "bar") return <Bars data={(viz.data as any[]) ?? []} />;
  if (viz.kind === "kpi") return <Kpi data={viz.data} />;
  if (viz.kind === "table") return <Table data={(viz.data as any[]) ?? []} />;
  // network / map / timeline: fallback v1 — mostra os dados em bruto (as fontes ficam por baixo).
  return <pre className="overflow-auto rounded bg-black/30 p-3 text-xs text-muted">{JSON.stringify(viz.data, null, 2)}</pre>;
}
