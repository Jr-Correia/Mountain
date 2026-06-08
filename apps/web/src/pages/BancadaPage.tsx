import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { PageHead, Panel } from "../components/system/Panel";
import { getWorkbenchThemes, getWorkbenchFields, composeWorkbench, getRelate } from "../api";
import type { WorkbenchFieldRef, WorkbenchComposeResult, RelateResult } from "../types";
import { num } from "../format";

const LINE_COLORS = ["#d8a64a", "#6ea8fe", "#4ec5b8", "#e5575b", "#b07cff", "#7c9cff", "#f472b6", "#86efac"];
const STORAGE_KEY = "mountain:bancada:v1";

type ChartKind = "line" | "bar";

interface BancadaSaved {
  pinned: WorkbenchFieldRef[];
  theme: string;
  chartKind: ChartKind;
  view: "chart" | "table";
}

function loadSaved(): Partial<BancadaSaved> | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as BancadaSaved) : null;
  } catch {
    return null;
  }
}

function fmtCompact(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(0)}k`;
  return String(Math.round(v * 100) / 100);
}

function axisForSeries(series: WorkbenchComposeResult["series"], dual: boolean): Record<string, "left" | "right"> {
  if (!dual) return Object.fromEntries(series.map((s) => [s.id, "left"]));
  const units = [...new Set(series.map((s) => s.unit ?? ""))];
  const rightUnit = units.find((u) => u && u !== series[0]?.unit) ?? units[1] ?? "";
  const out: Record<string, "left" | "right"> = {};
  for (const s of series) out[s.id] = s.unit === rightUnit && rightUnit ? "right" : "left";
  return out;
}

function CorrelatePanel({ pinned }: { pinned: WorkbenchFieldRef[] }) {
  const [x, setX] = useState(pinned[0]?.id ?? "");
  const [y, setY] = useState(pinned[1]?.id ?? "");
  const [res, setRes] = useState<RelateResult | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!pinned.some((p) => p.id === x)) setX(pinned[0]?.id ?? "");
    if (!pinned.some((p) => p.id === y)) setY(pinned[1]?.id ?? pinned[0]?.id ?? "");
  }, [pinned, x, y]);

  async function run() {
    if (!x || !y || x === y) return;
    setLoading(true);
    try { setRes(await getRelate(x, y)); }
    catch { setRes(null); }
    finally { setLoading(false); }
  }

  const badge = (v: string) =>
    v === "valido" ? { t: "plausível", c: "#16a34a" }
    : v === "espuria" ? { t: "provável espúria", c: "#dc2626" }
    : { t: "insuficiente", c: "#6b7280" };

  return (
    <Panel title="Relacionar par (correlação)" bodyStyle={{ padding: 12 }}>
      <p className="mb-2 text-xs text-faint">Escolhe duas séries fixadas. r sobre diferenças — pista, não causalidade.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs">
          <span className="text-faint">X</span>
          <select className="mt-1 block rounded border border-line bg-surface px-2 py-1 text-xs" value={x} onChange={(e) => setX(e.target.value)}>
            {pinned.map((p) => <option key={p.id} value={p.id}>{p.label.slice(0, 40)}</option>)}
          </select>
        </label>
        <label className="text-xs">
          <span className="text-faint">Y</span>
          <select className="mt-1 block rounded border border-line bg-surface px-2 py-1 text-xs" value={y} onChange={(e) => setY(e.target.value)}>
            {pinned.map((p) => <option key={p.id} value={p.id}>{p.label.slice(0, 40)}</option>)}
          </select>
        </label>
        <button type="button" disabled={loading || !x || !y || x === y} className="rounded border border-line px-3 py-1.5 text-xs hover:border-gold/40" onClick={() => void run()}>
          {loading ? "…" : "Calcular"}
        </button>
        <Link to={`/relacionar?x=${encodeURIComponent(x)}&y=${encodeURIComponent(y)}`} className="text-xs text-gold hover:underline">Abrir em Relacionar →</Link>
      </div>
      {res && (
        <div className="mt-3 rounded border border-line/60 bg-ink/20 p-3 text-xs">
          <span className="rounded-full px-2 py-0.5 text-[10px] text-white" style={{ background: badge(res.correlate.verdict).c }}>
            {badge(res.correlate.verdict).t}
          </span>
          <span className="ml-2 text-faint">r Δ = {res.correlate.rDiff?.toFixed(3) ?? "—"} · N = {res.correlate.n}</span>
          {res.correlate.avisos[0] && <div className="mt-1 text-faint">{res.correlate.avisos[0]}</div>}
        </div>
      )}
    </Panel>
  );
}

export function BancadaPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const saved = useMemo(() => loadSaved(), []);
  const [themes, setThemes] = useState<{ theme: string; count: number }[]>([]);
  const [theme, setTheme] = useState(saved?.theme ?? "");
  const [q, setQ] = useState("");
  const [catalog, setCatalog] = useState<WorkbenchFieldRef[]>([]);
  const [pinned, setPinned] = useState<WorkbenchFieldRef[]>(saved?.pinned ?? []);
  const [data, setData] = useState<WorkbenchComposeResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<"chart" | "table">(saved?.view ?? "chart");
  const [chartKind, setChartKind] = useState<ChartKind>(saved?.chartKind ?? "line");

  useEffect(() => {
    const fromUrl = searchParams.get("f")?.split(",").filter(Boolean) ?? [];
    if (fromUrl.length > 0) {
      getWorkbenchFields().then((all) => {
        const picked = fromUrl.map((id) => all.find((x) => x.id === id)).filter(Boolean) as WorkbenchFieldRef[];
        if (picked.length) setPinned(picked);
      }).catch(() => {});
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    getWorkbenchThemes().then((t) => {
      setThemes(t);
      if (!theme && t[0]) setTheme(t[0].theme);
    }).catch((e) => setErr(String(e)));
  }, [theme]);

  useEffect(() => {
    setLoading(true);
    getWorkbenchFields({ theme: theme || undefined, q: q || undefined })
      .then(setCatalog)
      .catch((e) => setErr(String(e)))
      .finally(() => setLoading(false));
  }, [theme, q]);

  useEffect(() => {
    const payload: BancadaSaved = { pinned, theme, chartKind, view };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  }, [pinned, theme, chartKind, view]);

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
    setErr(null);
    setPinned((p) => [...p, f]);
  }

  function unpin(id: string) {
    setPinned((p) => p.filter((x) => x.id !== id));
  }

  const chartData = useMemo(() => data?.aligned ?? [], [data]);
  const dualAxis = useMemo(() => {
    if (!data?.series.length) return false;
    const units = new Set(data.series.map((s) => s.unit ?? ""));
    return units.size >= 2;
  }, [data]);
  const yAxisMap = useMemo(() => (data ? axisForSeries(data.series, dualAxis) : {}), [data, dualAxis]);

  const chartEl = data?.series.length ? (
    <div style={{ width: "100%", height: 360 }}>
      <ResponsiveContainer>
        {chartKind === "line" ? (
          <LineChart data={chartData} margin={{ top: 8, right: dualAxis ? 48 : 16, bottom: 4, left: 4 }}>
            <CartesianGrid stroke="#262c38" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="year" tick={{ fill: "#6a7180", fontSize: 11 }} stroke="#262c38" />
            <YAxis yAxisId="left" tick={{ fill: "#6a7180", fontSize: 11 }} stroke="#262c38" width={56} tickFormatter={fmtCompact} />
            {dualAxis && <YAxis yAxisId="right" orientation="right" tick={{ fill: "#6a7180", fontSize: 11 }} stroke="#262c38" width={48} tickFormatter={fmtCompact} />}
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
                yAxisId={yAxisMap[s.id]}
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
        ) : (
          <BarChart data={chartData} margin={{ top: 8, right: dualAxis ? 48 : 16, bottom: 4, left: 4 }}>
            <CartesianGrid stroke="#262c38" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="year" tick={{ fill: "#6a7180", fontSize: 11 }} stroke="#262c38" />
            <YAxis yAxisId="left" tick={{ fill: "#6a7180", fontSize: 11 }} stroke="#262c38" width={56} tickFormatter={fmtCompact} />
            {dualAxis && <YAxis yAxisId="right" orientation="right" tick={{ fill: "#6a7180", fontSize: 11 }} stroke="#262c38" width={48} tickFormatter={fmtCompact} />}
            <Tooltip
              contentStyle={{ background: "#14181f", border: "1px solid #262c38", borderRadius: 8, fontSize: 12 }}
              formatter={(v: number, name: string) => {
                const s = data.series.find((x) => x.id === name);
                return [v == null ? "—" : num(v), s?.label.slice(0, 40) ?? name];
              }}
            />
            <Legend formatter={(id: string) => data.series.find((s) => s.id === id)?.label.slice(0, 28) ?? id} />
            {data.series.map((s, i) => (
              <Bar
                key={s.id}
                yAxisId={yAxisMap[s.id]}
                dataKey={s.id}
                name={s.id}
                fill={LINE_COLORS[i % LINE_COLORS.length]}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  ) : null;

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
              <p className="text-sm text-faint">Clica num campo à esquerda para o adicionar. Agrupa automaticamente por <strong>ano</strong>. O painel guarda-se no browser.</p>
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
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={`rounded px-3 py-1 text-xs ${view === "chart" ? "bg-gold/20 text-gold" : "border border-line"}`} onClick={() => setView("chart")}>Gráfico</button>
              <button type="button" className={`rounded px-3 py-1 text-xs ${view === "table" ? "bg-gold/20 text-gold" : "border border-line"}`} onClick={() => setView("table")}>Tabela</button>
              {view === "chart" && (
                <>
                  <button type="button" className={`rounded px-3 py-1 text-xs ${chartKind === "line" ? "bg-gold/20 text-gold" : "border border-line"}`} onClick={() => setChartKind("line")}>Linha</button>
                  <button type="button" className={`rounded px-3 py-1 text-xs ${chartKind === "bar" ? "bg-gold/20 text-gold" : "border border-line"}`} onClick={() => setChartKind("bar")}>Barras</button>
                </>
              )}
              {pinned.length > 0 && (
                <>
                  <button
                    type="button"
                    className="text-xs text-faint hover:text-gold"
                    onClick={() => {
                      const f = pinned.map((p) => p.id).join(",");
                      void navigator.clipboard.writeText(`${window.location.origin}/bancada?f=${encodeURIComponent(f)}`);
                    }}
                  >
                    Copiar link
                  </button>
                  <button type="button" className="ml-auto text-xs text-faint hover:text-text" onClick={() => setPinned([])}>Limpar painel</button>
                </>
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
            ) : chartEl}
            <p className="mt-2 text-[11px] text-faint">
              Eixo: país × ano.{dualAxis ? " Duplo eixo Y quando as unidades diferem." : ""} Pista, não veredicto.
            </p>
          </Panel>

          {pinned.length >= 2 && <CorrelatePanel pinned={pinned} />}
        </div>
      </div>
    </div></div>
  );
}
