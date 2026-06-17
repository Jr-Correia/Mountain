import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from "recharts";
import type { AskViz } from "../api";
import { AskNetworkViz } from "./viz/AskNetworkViz";
import { QueueGeoMap } from "./maven/QueueGeoMap";
import type { QueueGeoBucket } from "../types";

const isNumeric = (v: unknown) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));

/** Escolhe a coluna de valor (numérica) e a de rótulo. Robusto a: (a) numéricos que o
 *  Postgres devolve como STRING (typeof "number" falhava), e (b) a reordenação de chaves
 *  do jsonb (a posição não é fiável). Valor = última coluna cujos valores são todos numéricos. */
export function pickBarColumns(data: Record<string, unknown>[]): { labelKey: string; valueKey: string } {
  const keys = Object.keys(data[0] ?? {});
  const valueKey = [...keys].reverse().find((k) => data.every((d) => isNumeric(d[k]))) ?? keys[keys.length - 1];
  const labelKey = keys.find((k) => k !== valueKey) ?? keys[0];
  return { labelKey, valueKey };
}

function pickTimelineKeys(data: Record<string, unknown>[], encoding?: Record<string, unknown>) {
  if (encoding?.x && encoding?.y) {
    return { xKey: String(encoding.x), yKey: String(encoding.y) };
  }
  const { labelKey, valueKey } = pickBarColumns(data);
  const keys = Object.keys(data[0] ?? {});
  const xKey = keys.find((k) => /year|ano|period|date/i.test(k)) ?? labelKey;
  const yKey = valueKey;
  return { xKey, yKey };
}

function Bars({ data }: { data: any[] }) {
  if (!data?.length) return <p className="text-sm text-muted">Sem dados.</p>;
  const { labelKey, valueKey } = pickBarColumns(data);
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

function Timeline({ data, encoding }: { data: any[]; encoding?: Record<string, unknown> }) {
  if (!data?.length) return <p className="text-sm text-muted">Sem dados.</p>;
  const { xKey, yKey } = pickTimelineKeys(data, encoding);
  const rows = data.map((d) => ({ x: d[xKey], y: Number(d[yKey]) }));
  return (
    <div style={{ width: "100%", height: 280 }}>
      <ResponsiveContainer>
        <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
          <CartesianGrid stroke="#262c38" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="x" tick={{ fill: "#6a7180", fontSize: 11 }} stroke="#262c38" />
          <YAxis tick={{ fill: "#6a7180", fontSize: 11 }} stroke="#262c38" width={56} />
          <Tooltip
            contentStyle={{ background: "#14181f", border: "1px solid #262c38", borderRadius: 8, fontSize: 12 }}
            formatter={(v: number) => [v.toLocaleString("pt-PT"), yKey]}
          />
          <Line type="monotone" dataKey="y" stroke="#d8a64a" strokeWidth={2} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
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

function isGeoBuckets(data: unknown): data is QueueGeoBucket[] {
  return Array.isArray(data) && data.length > 0 && typeof (data[0] as QueueGeoBucket).geocod === "string";
}

export function VizRenderer({ viz }: { viz: AskViz }) {
  if (viz.kind === "bar") return <Bars data={(viz.data as any[]) ?? []} />;
  if (viz.kind === "timeline") return <Timeline data={(viz.data as any[]) ?? []} encoding={viz.encoding} />;
  if (viz.kind === "kpi") return <Kpi data={viz.data} />;
  if (viz.kind === "table") return <Table data={(viz.data as any[]) ?? []} />;
  if (viz.kind === "network") return <AskNetworkViz data={viz.data} />;
  if (viz.kind === "map") {
    if (isGeoBuckets(viz.data)) return <QueueGeoMap buckets={viz.data} height={280} />;
    if (Array.isArray(viz.data) && viz.data.length) return <Bars data={viz.data as Record<string, unknown>[]} />;
  }
  return <pre className="overflow-auto rounded bg-black/30 p-3 text-xs text-muted">{JSON.stringify(viz.data, null, 2)}</pre>;
}
