import { useCallback, useEffect, useMemo, useState } from "react";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { PageHead, Panel } from "../components/system/Panel";
import { getWorkbenchThemes, getWorkbenchFields, composeWorkbench } from "../api";
import type { WorkbenchFieldRef, WorkbenchComposeResult } from "../types";
import { num } from "../format";

const LINE_COLORS = ["#d8a64a", "#6ea8fe", "#4ec5b8", "#e5575b", "#b07cff", "#7c9cff", "#f472b6", "#86efac"];

function fmtCompact(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(0)}k`;
  return String(Math.round(v * 100) / 100);
}

export function BancadaPage() {
  const [themes, setThemes] = useState<{ theme: string; count: number }[]>([]);
  const [theme, setTheme] = useState("");
  const [q, setQ] = useState("");
  const [catalog, setCatalog] = useState<WorkbenchFieldRef[]>([]);
  const [pinned, setPinned] = useState<WorkbenchFieldRef[]>([]);
  const [data, setData] = useState<WorkbenchComposeResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<"chart" | "table">("chart");

  useEffect(() => {
    getWorkbenchThemes().then((t) => { setThemes(t); if (t[0]) setTheme(t[0].theme); }).catch((e) => setErr(String(e)));
  }, []);

  useEffect(() => {
    setLoading(true);
    getWorkbenchFields({ theme: theme || undefined, q: q || undefined })
      .then(setCatalog)
      .catch((e) => setErr(String(e)))
      .finally(() => setLoading(false));
  }, [theme, q]);

  const refresh = useCallback(async (ids: string[]) => {
    if (ids.length === 0) { setData(null); return; }
    setLoading(true); setErr(null);
    try {
      setData(await composeWorkbench(ids));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh(pinned.map((p) => p.id));
  }, [pinned, refresh]);

  function pin(f: WorkbenchFieldRef) {
    if (pinned.some((p) => p.id === f.id)) return;
    if (pinned.length >= 8) { setErr("Máximo 8 séries no painel."); return; }
    setPinned((p) => [...p, f]);
  }

  function unpin(id: string) {
    setPinned((p) => p.filter((x) => x.id !== id));
  }

  const chartData = useMemo(() => data?.aligned ?? [], [data]);

  return (
    <div className="work"><div className="work-pad">
      <PageHead
        crumb="Análise / Bancada"
        title="Bancada de investigação"
        desc="Escolhe campos do catálogo, fixa-os no painel e vê séries alinhadas por ano. Cruza contratos com indicadores (educação, saúde, finanças…)."
      />

      {err && <div className="mb-3 text-sm text-red-400">{err}</div>}

      <div className="grid gap-3" style={{ gridTemplateColumns: "minmax(260px, 320px) 1fr", alignItems: "start" }}>
        <Panel title="Catálogo de campos" bodyStyle={{ padding: 12 }}>
          <input
            className="mb-2 w-full rounded border border-line bg-surface px-2 py-1.5 text-sm"
            placeholder="Pesquisar…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select
            className="mb-3 w-full rounded border border-line bg-surface px-2 py-1.5 text-sm"
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
          >
            {themes.map((t) => (
              <option key={t.theme} value={t.theme}>{t.theme} ({t.count})</option>
            ))}
          </select>
          <div className="max-h-[52vh] space-y-1 overflow-y-auto">
            {loading && catalog.length === 0 && <div className="text-xs text-faint">A carregar…</div>}
            {catalog.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => pin(f)}
                disabled={pinned.some((p) => p.id === f.id)}
                className="w-full rounded border border-line/60 bg-ink/30 px-2 py-2 text-left text-xs transition hover:border-gold/40 hover:bg-gold/5 disabled:opacity-40"
              >
                <div className="font-medium text-text">{f.label}</div>
                <div className="text-faint">{f.group} · {f.source}{f.unit ? ` · ${f.unit}` : ""}</div>
              </button>
            ))}
          </div>
        </Panel>

        <div className="flex flex-col gap-3">
          <Panel title="Painel (séries fixadas)" bodyStyle={{ padding: 12 }}>
            {pinned.length === 0 ? (
              <p className="text-sm text-faint">Clica num campo à esquerda para o adicionar. Agrupa automaticamente por <strong>ano</strong>.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {pinned.map((p, i) => (
                  <span
                    key={p.id}
                    className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 text-xs"
                    style={{ borderColor: LINE_COLORS[i % LINE_COLORS.length] }}
                  >
                    <span className="inline-block h-2 w-2 rounded-full" style={{ background: LINE_COLORS[i % LINE_COLORS.length] }} />
                    {p.label.slice(0, 48)}{p.label.length > 48 ? "…" : ""}
                    <button type="button" className="text-faint hover:text-text" onClick={() => unpin(p.id)} aria-label="Remover">×</button>
                  </span>
                ))}
              </div>
            )}
            <div className="mt-3 flex gap-2">
              <button type="button" className={`rounded px-3 py-1 text-xs ${view === "chart" ? "bg-gold/20 text-gold" : "border border-line"}`} onClick={() => setView("chart")}>Gráfico</button>
              <button type="button" className={`rounded px-3 py-1 text-xs ${view === "table" ? "bg-gold/20 text-gold" : "border border-line"}`} onClick={() => setView("table")}>Tabela</button>
              {pinned.length > 0 && (
                <button type="button" className="ml-auto text-xs text-faint hover:text-text" onClick={() => setPinned([])}>Limpar painel</button>
              )}
            </div>
          </Panel>

          <Panel title={view === "chart" ? "Séries por ano" : "Dados alinhados"} bodyStyle={{ padding: 12 }}>
            {!data?.series.length ? (
              <div className="flex h-48 items-center justify-center text-sm text-faint">Adiciona campos ao painel para ver o cruzamento.</div>
            ) : view === "table" ? (
              <div className="max-h-[50vh] overflow-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-faint">
                      <th className="px-2 py-1">Ano</th>
                      {data.series.map((s) => <th key={s.id} className="px-2 py-1">{s.label.slice(0, 30)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {chartData.map((row) => (
                      <tr key={row.year} className="border-t border-line/40">
                        <td className="px-2 py-1 font-mono">{row.year}</td>
                        {data.series.map((s) => (
                          <td key={s.id} className="px-2 py-1 tabular-nums">
                            {row[s.id] == null ? "—" : num(row[s.id] as number)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ width: "100%", height: 360 }}>
                <ResponsiveContainer>
                  <LineChart data={chartData} margin={{ top: 8, right: 16, bottom: 4, left: 4 }}>
                    <CartesianGrid stroke="#262c38" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="year" tick={{ fill: "#6a7180", fontSize: 11 }} stroke="#262c38" />
                    <YAxis tick={{ fill: "#6a7180", fontSize: 11 }} stroke="#262c38" width={56} tickFormatter={fmtCompact} />
                    <Tooltip
                      contentStyle={{ background: "#14181f", border: "1px solid #262c38", borderRadius: 8, fontSize: 12 }}
                      formatter={(v: number, name: string) => {
                        const s = data.series.find((x) => x.id === name);
                        return [v == null ? "—" : num(v), s?.label.slice(0, 40) ?? name];
                      }}
                    />
                    <Legend formatter={(id: string) => data.series.find((s) => s.id === id)?.label.slice(0, 28) ?? id} />
                    {data.series.map((s, i) => (
                      <Line
                        key={s.id}
                        type="monotone"
                        dataKey={s.id}
                        name={s.id}
                        stroke={LINE_COLORS[i % LINE_COLORS.length]}
                        strokeWidth={2}
                        dot={false}
                        connectNulls
                        isAnimationActive={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
            <p className="mt-2 text-[11px] text-faint">
              Eixo: país × ano. Séries com escalas diferentes aparecem no mesmo gráfico — usa a tabela para valores exactos.
              Pista, não veredicto.
            </p>
          </Panel>
        </div>
      </div>
    </div></div>
  );
}
