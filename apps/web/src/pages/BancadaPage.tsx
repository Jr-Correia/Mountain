import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteScroll } from "../hooks/useInfiniteScroll";

const CATALOG_PAGE = 60;
import { Link, useSearchParams } from "react-router-dom";
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import { PageHead, Panel } from "../components/system/Panel";
import {
  getWorkbenchThemes, getWorkbenchFields, composeWorkbench, getRelate, getWorkbenchMunicipios, getWorkbenchMesh, getWorkbenchSlices,
} from "../api";
import type { WorkbenchFieldRef, WorkbenchComposeResult, RelateResult, WorkbenchMunicipio, WorkbenchMeshResult, WorkbenchSliceInfo, CountrySerie } from "../types";
import { BancadaMesh } from "../components/BancadaMesh";
import { BancadaSplitCharts } from "../components/BancadaSplitCharts";
import { BancadaSlicePicker } from "../components/BancadaSlicePicker";
import { encodeFieldSlice } from "../lib/field-id";
import { catalogFieldLabel } from "../lib/indicator-label";
import { num } from "../format";
import {
  type BancadaWorkspaceState, type ChartKind, type WorkbenchGeo,
  loadBancadaStore, saveBancadaStore, getActiveWorkspace, upsertWorkspace,
} from "../lib/bancada-workspaces";

const LINE_COLORS = ["#d8a64a", "#6ea8fe", "#4ec5b8", "#e5575b", "#b07cff", "#7c9cff", "#f472b6", "#86efac"];

function fmtCompact(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(0)}k`;
  return String(Math.round(v * 100) / 100);
}

function seriesPointCount(series: CountrySerie[], id: string): number {
  return series.find((s) => s.id === id)?.points.length ?? 0;
}

function chartRowsFromSeries(series: CountrySerie[]): { year: number; [key: string]: number | null }[] {
  const years = new Set<number>();
  for (const s of series) for (const p of s.points) years.add(p.year);
  return [...years].sort((a, b) => a - b).map((year) => {
    const row: { year: number; [key: string]: number | null } = { year };
    for (const s of series) {
      row[s.id] = s.points.find((p) => p.year === year)?.value ?? null;
    }
    return row;
  });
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
  const storeRef = useRef(loadBancadaStore());
  const activeWs = useMemo(() => getActiveWorkspace(storeRef.current), [storeRef.current.activeId]);

  const [workspaceId, setWorkspaceId] = useState(activeWs.id);
  const [workspaceName, setWorkspaceName] = useState(activeWs.name);
  const [workspaces, setWorkspaces] = useState(storeRef.current.workspaces);

  const [themes, setThemes] = useState<{ theme: string; count: number }[]>([]);
  const [theme, setTheme] = useState(activeWs.state.theme);
  const [q, setQ] = useState("");
  const [catalog, setCatalog] = useState<WorkbenchFieldRef[]>([]);
  const [pinned, setPinned] = useState<WorkbenchFieldRef[]>(activeWs.state.pinned);
  const [geo, setGeo] = useState<WorkbenchGeo>(activeWs.state.geo);
  const [geocod, setGeocod] = useState(activeWs.state.geocod);
  const [municipio, setMunicipio] = useState(activeWs.state.municipio);
  const [muniQ, setMuniQ] = useState("");
  const [muniHits, setMuniHits] = useState<WorkbenchMunicipio[]>([]);

  const [data, setData] = useState<WorkbenchComposeResult | null>(null);
  const [mesh, setMesh] = useState<WorkbenchMeshResult | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataLoadingSlow, setDataLoadingSlow] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<BancadaWorkspaceState["view"]>(activeWs.state.view);
  const [debouncedQ, setDebouncedQ] = useState(q);
  const [catalogOffset, setCatalogOffset] = useState(0);
  const [catalogHasMore, setCatalogHasMore] = useState(false);
  const catalogRef = useRef<HTMLDivElement>(null);
  const [chartKind, setChartKind] = useState<ChartKind>(activeWs.state.chartKind);
  const [slicePick, setSlicePick] = useState<{ field: WorkbenchFieldRef; info: WorkbenchSliceInfo } | null>(null);
  const [sliceLoading, setSliceLoading] = useState(false);
  const [clickingId, setClickingId] = useState<string | null>(null);

  const geoParams = useMemo(() => ({
    geo,
    geocod: geo === "muni" && geocod ? geocod : undefined,
  }), [geo, geocod]);

  function persistState(next?: Partial<BancadaWorkspaceState>) {
    const state: BancadaWorkspaceState = {
      pinned, theme, chartKind, view, geo, geocod, municipio, ...next,
    };
    const ws = { id: workspaceId, name: workspaceName, updatedAt: Date.now(), state };
    const store = upsertWorkspace({ activeId: workspaceId, workspaces }, ws);
    storeRef.current = store;
    saveBancadaStore(store);
    setWorkspaces(store.workspaces);
  }

  function loadWorkspace(id: string) {
    const ws = workspaces.find((w) => w.id === id);
    if (!ws) return;
    setWorkspaceId(ws.id);
    setWorkspaceName(ws.name);
    setPinned(ws.state.pinned);
    setTheme(ws.state.theme);
    setChartKind(ws.state.chartKind);
    setView(ws.state.view);
    setGeo(ws.state.geo);
    setGeocod(ws.state.geocod);
    setMunicipio(ws.state.municipio);
    const store = { activeId: id, workspaces };
    storeRef.current = store;
    saveBancadaStore(store);
  }

  function newWorkspace() {
    const ws = {
      id: crypto.randomUUID(),
      name: `Painel ${workspaces.length + 1}`,
      updatedAt: Date.now(),
      state: { pinned: [], theme: themes[0]?.theme ?? "", chartKind: "line" as ChartKind, view: "combined" as const, geo: "pais" as WorkbenchGeo, geocod: "", municipio: "" },
    };
    const store = upsertWorkspace({ activeId: ws.id, workspaces }, ws);
    storeRef.current = store;
    saveBancadaStore(store);
    setWorkspaces(store.workspaces);
    loadWorkspace(ws.id);
  }

  function saveAs() {
    const name = window.prompt("Nome do painel guardado:", workspaceName);
    if (!name?.trim()) return;
    const ws = {
      id: crypto.randomUUID(),
      name: name.trim(),
      updatedAt: Date.now(),
      state: { pinned, theme, chartKind, view, geo, geocod, municipio },
    };
    const store = upsertWorkspace({ activeId: ws.id, workspaces }, ws);
    storeRef.current = store;
    saveBancadaStore(store);
    setWorkspaces(store.workspaces);
    setWorkspaceId(ws.id);
    setWorkspaceName(ws.name);
  }

  function renameWorkspace() {
    const name = window.prompt("Novo nome:", workspaceName);
    if (!name?.trim()) return;
    setWorkspaceName(name.trim());
    setTimeout(() => persistState(), 0);
  }

  function deleteWorkspace() {
    if (workspaces.length <= 1) { setErr("Tem de existir pelo menos um painel."); return; }
    if (!window.confirm(`Apagar "${workspaceName}"?`)) return;
    const rest = workspaces.filter((w) => w.id !== workspaceId);
    const store = { activeId: rest[0]!.id, workspaces: rest };
    storeRef.current = store;
    saveBancadaStore(store);
    setWorkspaces(rest);
    loadWorkspace(rest[0]!.id);
  }

  useEffect(() => {
    const fromUrl = searchParams.get("f")?.split(",").filter(Boolean) ?? [];
    if (fromUrl.length > 0) {
      getWorkbenchFields({ ids: fromUrl }).then((picked) => {
        if (picked.length) setPinned(picked);
      }).catch(() => {});
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    persistState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinned, theme, chartKind, view, geo, geocod, municipio, workspaceId, workspaceName]);

  useEffect(() => {
    getWorkbenchThemes(geoParams).then((t) => {
      setThemes(t);
      setTheme((prev) => prev || t[0]?.theme || "");
    }).catch((e) => setErr(String(e)));
  }, [geoParams]);

  const fetchCatalogPage = useCallback(async (offset: number, append: boolean) => {
    if (geo === "muni" && !geocod) { setCatalog([]); return; }
    if (!theme && !debouncedQ) { setCatalog([]); return; }
    const limit = debouncedQ ? 120 : CATALOG_PAGE;
    setCatalogLoading(true);
    try {
      const rows = await getWorkbenchFields({
        theme: theme || undefined,
        q: debouncedQ || undefined,
        limit,
        offset,
        ...geoParams,
      });
      setCatalog((prev) => {
        if (!append) return rows;
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...rows.filter((r) => !seen.has(r.id))];
      });
      setCatalogHasMore(rows.length >= limit);
      setCatalogOffset(offset + limit);
      setErr(null);
    } catch (e) {
      setErr(String(e));
    } finally {
      setCatalogLoading(false);
    }
  }, [theme, debouncedQ, geoParams, geo, geocod]);

  useEffect(() => {
    setCatalogOffset(0);
    void fetchCatalogPage(0, false);
  }, [fetchCatalogPage]);

  const loadMoreCatalog = useCallback(() => {
    if (catalogLoading || !catalogHasMore) return;
    void fetchCatalogPage(catalogOffset, true);
  }, [catalogLoading, catalogHasMore, catalogOffset, fetchCatalogPage]);

  useInfiniteScroll(catalogRef, loadMoreCatalog, catalogHasMore && !catalogLoading);

  useEffect(() => {
    if (geo !== "muni" || muniQ.trim().length < 2) { setMuniHits([]); return; }
    const t = setTimeout(() => {
      getWorkbenchMunicipios(muniQ).then(setMuniHits).catch(() => setMuniHits([]));
    }, 250);
    return () => clearTimeout(t);
  }, [muniQ, geo]);

  const refresh = useCallback(async (ids: string[]) => {
    if (ids.length === 0) { setData(null); return; }
    if (geo === "muni" && !geocod) { setData(null); return; }
    setDataLoading(true);
    setDataLoadingSlow(false);
    setErr(null);
    const slowTimer = window.setTimeout(() => setDataLoadingSlow(true), 4000);
    try {
      const result = await composeWorkbench(ids, geoParams);
      setData(result);
      if (result.resolvedIds?.length) {
        const idMap = new Map(ids.map((id, i) => [id, result.resolvedIds![i] ?? id]));
        setPinned((prev) => {
          let changed = false;
          const next = prev.map((p) => {
            const newId = idMap.get(p.id);
            if (!newId || newId === p.id) return p;
            changed = true;
            return { ...p, id: newId, censusFamily: newId.includes("@family") || p.censusFamily };
          });
          return changed ? next : prev;
        });
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setData(null);
    } finally {
      window.clearTimeout(slowTimer);
      setDataLoading(false);
      setDataLoadingSlow(false);
    }
  }, [geo, geocod, geoParams]);

  useEffect(() => {
    void refresh(pinned.map((p) => p.id));
  }, [pinned, refresh]);

  useEffect(() => {
    const ids = pinned.map((p) => p.id);
    if (view !== "mesh" || ids.length < 2 || (geo === "muni" && !geocod)) {
      setMesh(null);
      return;
    }
    getWorkbenchMesh(ids, geoParams).then(setMesh).catch(() => setMesh(null));
  }, [pinned, view, geo, geocod, geoParams]);

  function pinMany(fields: WorkbenchFieldRef[]) {
    setSlicePick(null);
    setErr(null);
    const room = 8 - pinned.length;
    if (room <= 0) { setErr("Máximo 8 séries no painel."); return; }
    const candidates = fields.filter((f) => !pinned.some((p) => p.id === f.id)).slice(0, room);
    if (!candidates.length) return;
    void (async () => {
      try {
        const resolved = await getWorkbenchFields({ ids: candidates.map((f) => f.id) });
        const add = resolved.filter((f) => !pinned.some((p) => p.id === f.id)).slice(0, room);
        if (add.length) {
          setPinned((p) => [...p, ...add]);
          if (add.some((f) => f.censusFamily)) setView("table");
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      }
    })();
  }

  function pinFromSlice(field: WorkbenchFieldRef, s: WorkbenchSliceInfo["slices"][0]) {
    pinMany([{
      ...field,
      id: encodeFieldSlice(field.id, s.region_code, s.category),
      label: `${field.label} (${s.label})`,
      sliceLabel: s.label,
    }]);
  }

  async function onCatalogClick(f: WorkbenchFieldRef) {
    if (pinned.some((p) => p.id === f.id)) return;
    if (pinned.length >= 8) { setErr("Máximo 8 séries no painel."); return; }
    if (!f.id.startsWith("ind:")) {
      pinMany([f]);
      return;
    }
    setClickingId(f.id);
    setSliceLoading(true);
    setSlicePick(null);
    setErr(null);
    try {
      const info = await getWorkbenchSlices(f.id, geoParams);
      const { slices, groups } = info;
      if (slices.length === 0) {
        setErr(`Sem recortes para «${f.label.slice(0, 72)}» neste âmbito (${geoLabel}).`);
        return;
      }
      const nationalOnly = geo === "pais" && slices.every((s) => ["PT", "1", "0", "00"].includes(s.region_code));
      if (slices.length === 1 || (nationalOnly && groups.byCategory.length <= 1)) {
        pinFromSlice(f, slices[0]!);
        return;
      }
      setSlicePick({ field: f, info });
      catalogRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSliceLoading(false);
      setClickingId(null);
    }
  }

  function unpin(id: string) {
    setPinned((p) => p.filter((x) => x.id !== id));
  }

  function selectMuni(m: WorkbenchMunicipio) {
    setGeocod(m.geocod);
    setMunicipio(m.municipio);
    setMuniQ(m.municipio);
    setMuniHits([]);
    setPinned([]);
  }

  const chartData = useMemo(
    () => (data?.series.length ? chartRowsFromSeries(data.series) : []),
    [data],
  );
  const singleYearPanel = useMemo(() => {
    if (!data?.series.length || chartData.length !== 1) return null;
    if (pinned.some((p) => p.censusFamily && (p.familySpan?.waves ?? 0) >= 2)) return null;
    const y = chartData[0]!.year;
    const spans = data.series.map((s) => s.span).filter((s) => s.from != null);
    if (spans.every((s) => s.from === y && s.to === y)) return y;
    return null;
  }, [data, chartData, pinned]);
  const missingSeries = useMemo(() => {
    if (!data || dataLoading) return [] as WorkbenchFieldRef[];
    const loaded = new Set(data.series.map((s) => s.id));
    const resolved = new Set(data.resolvedIds ?? []);
    return pinned.filter((p) => !loaded.has(p.id) && !resolved.has(p.id));
  }, [data, pinned, dataLoading]);
  const dualAxis = useMemo(() => {
    if (!data?.series.length) return false;
    return new Set(data.series.map((s) => s.unit ?? "")).size >= 2;
  }, [data]);
  const yAxisMap = useMemo(() => (data ? axisForSeries(data.series, dualAxis) : {}), [data, dualAxis]);

  const geoLabel = geo === "muni" && (municipio || geocod)
    ? `município × ano (${municipio || geocod})`
    : "país × ano";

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
              <Line key={s.id} yAxisId={yAxisMap[s.id]} type="monotone" dataKey={s.id} name={s.id}
                stroke={LINE_COLORS[i % LINE_COLORS.length]} strokeWidth={2}
                dot={seriesPointCount(data.series, s.id) <= 2}
                connectNulls isAnimationActive={false} />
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
              <Bar key={s.id} yAxisId={yAxisMap[s.id]} dataKey={s.id} name={s.id}
                fill={LINE_COLORS[i % LINE_COLORS.length]} isAnimationActive={false} />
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
        desc="Escolhe campos do catálogo, fixa-os no painel e vê séries alinhadas por ano — a nível país ou município."
      />

      {err && <div className="mb-3 text-sm text-red-400">{err}</div>}

      <Panel title="Painéis guardados" bodyStyle={{ padding: 12 }}>
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="rounded border border-line bg-surface px-2 py-1.5 text-sm"
            value={workspaceId}
            onChange={(e) => loadWorkspace(e.target.value)}
          >
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
          <button type="button" className="rounded border border-line px-2 py-1 text-xs" onClick={newWorkspace}>Novo</button>
          <button type="button" className="rounded border border-line px-2 py-1 text-xs" onClick={saveAs}>Guardar como…</button>
          <button type="button" className="rounded border border-line px-2 py-1 text-xs" onClick={renameWorkspace}>Renomear</button>
          <button type="button" className="rounded border border-line px-2 py-1 text-xs text-red-400" onClick={deleteWorkspace}>Apagar</button>
        </div>
      </Panel>

      <div className="mt-3 grid gap-3" style={{ gridTemplateColumns: "minmax(260px, 320px) 1fr", alignItems: "start" }}>
        <Panel title="Catálogo de campos" bodyStyle={{ padding: 12 }}>
          <div className="mb-3 flex gap-1">
            <button type="button" className={`flex-1 rounded px-2 py-1 text-xs ${geo === "pais" ? "bg-gold/20 text-gold" : "border border-line"}`}
              onClick={() => { setGeo("pais"); setPinned([]); }}>País</button>
            <button type="button" className={`flex-1 rounded px-2 py-1 text-xs ${geo === "muni" ? "bg-gold/20 text-gold" : "border border-line"}`}
              onClick={() => setGeo("muni")}>Município</button>
          </div>
          {geo === "muni" && (
            <div className="relative mb-3">
              <input
                className="w-full rounded border border-line bg-surface px-2 py-1.5 text-sm"
                placeholder="Pesquisar concelho…"
                value={muniQ}
                onChange={(e) => setMuniQ(e.target.value)}
              />
              {muniHits.length > 0 && (
                <div className="absolute z-10 mt-1 max-h-40 w-full overflow-auto rounded border border-line bg-surface shadow-lg">
                  {muniHits.map((m) => (
                    <button key={m.geocod} type="button" className="block w-full px-2 py-1.5 text-left text-xs hover:bg-gold/10"
                      onClick={() => selectMuni(m)}>
                      {m.municipio} <span className="text-faint">({m.distrito})</span>
                    </button>
                  ))}
                </div>
              )}
              {geocod && <div className="mt-1 text-[11px] text-faint">Seleccionado: {municipio || geocod}</div>}
            </div>
          )}
          <input
            className="mb-2 w-full rounded border border-line bg-surface px-2 py-1.5 text-sm"
            placeholder="Pesquisar campos…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            disabled={geo === "muni" && !geocod}
          />
          <select
            className="mb-3 w-full rounded border border-line bg-surface px-2 py-1.5 text-sm"
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
            disabled={geo === "muni" && !geocod}
          >
            {themes.map((t) => (
              <option key={t.theme} value={t.theme}>{t.theme} ({t.count})</option>
            ))}
          </select>
          {slicePick && (
            <BancadaSlicePicker
              field={slicePick.field}
              info={slicePick.info}
              slotsLeft={8 - pinned.length}
              onPin={pinMany}
              onCancel={() => setSlicePick(null)}
            />
          )}
          {sliceLoading && !slicePick && (
            <div className="mb-2 rounded border border-line/60 bg-ink/20 px-2 py-1.5 text-xs text-faint">
              A carregar recortes…
            </div>
          )}
          <div ref={catalogRef} className="max-h-[46vh] space-y-1 overflow-y-auto">
            {geo === "muni" && !geocod && <div className="text-xs text-faint">Escolhe um município para ver campos disponíveis.</div>}
            {geo !== "muni" || geocod ? (
              !theme && !debouncedQ
                ? <div className="text-xs text-faint">Escolhe um tema ou pesquisa para ver campos (não carregamos o catálogo inteiro).</div>
                : catalogLoading && catalog.length === 0
                  ? <div className="text-xs text-faint">A carregar…</div>
                  : null
            ) : null}
            {dataLoading && pinned.length > 0 && (
              <div className="text-[10px] text-faint">
                A actualizar séries…{dataLoadingSlow && " (a demorar — primeira carga pode levar alguns segundos)"}
              </div>
            )}
            {catalog.map((f) => (
              <button key={f.id} type="button" title={f.label}
                onClick={() => void onCatalogClick(f)}
                disabled={pinned.some((p) => p.id === f.id) || clickingId === f.id}
                className={`w-full rounded border border-line/60 bg-ink/30 px-2 py-2 text-left text-xs transition hover:border-gold/40 hover:bg-gold/5 disabled:opacity-40 ${clickingId === f.id ? "border-gold/40" : ""}`}>
                <div className="font-medium text-text leading-snug">
                  {clickingId === f.id ? "A carregar…" : catalogFieldLabel(f.label)}
                  {f.censusFamily && (
                    <span className="ml-1 rounded bg-gold/15 px-1 py-0.5 text-[9px] text-gold">
                      {f.familyKind === "census" ? "censos" : "série INE"}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-faint">
                  {f.group} · {f.source}{f.unit ? ` · ${f.unit}` : ""}
                  {f.familySpan?.from != null && f.familySpan.to != null && (
                    <span className="text-gold/90">
                      {" "}· {f.familySpan.from}–{f.familySpan.to}
                      {(f.familySpan.waves ?? 0) > 1 ? ` (${f.familySpan.waves} ondas)` : ""}
                    </span>
                  )}
                </div>
              </button>
            ))}
            {catalogHasMore && <div data-infinite-sentinel className="h-1" />}
            {catalogLoading && catalog.length > 0 && <div className="py-2 text-center text-[10px] text-faint">A carregar mais…</div>}
          </div>
        </Panel>

        <div className="flex flex-col gap-3">
          <Panel title={`Painel: ${workspaceName}`} bodyStyle={{ padding: 12 }}>
            {pinned.length === 0 ? (
              <p className="text-sm text-faint">
                Escolhe um campo com badge <strong>censos</strong> ou <strong>série INE</strong> e intervalo de anos — cada <strong>ano é uma linha</strong> na tabela, não um campo novo.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {pinned.map((p, i) => (
                  <span key={p.id} title={missingSeries.some((m) => m.id === p.id) ? "Sem série disponível para este recorte" : undefined}
                    className={`inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 text-xs ${missingSeries.some((m) => m.id === p.id) ? "opacity-50" : ""}`}
                    style={{ borderColor: LINE_COLORS[i % LINE_COLORS.length] }}>
                    <span className="inline-block h-2 w-2 rounded-full" style={{ background: LINE_COLORS[i % LINE_COLORS.length] }} />
                    {p.sliceLabel ? p.label.slice(0, 28) + "…" : p.label.slice(0, 48)}{!p.sliceLabel && p.label.length > 48 ? "…" : ""}
                    {p.sliceLabel && <span className="text-faint"> · {p.sliceLabel}</span>}
                    {p.familySpan?.from != null && p.familySpan.to != null && (
                      <span className="text-faint"> · {p.familySpan.from}–{p.familySpan.to}</span>
                    )}
                    <button type="button" className="text-faint hover:text-text" onClick={() => unpin(p.id)} aria-label="Remover">×</button>
                  </span>
                ))}
              </div>
            )}
            {missingSeries.length > 0 && (
              <p className="mt-2 text-[11px] text-amber-400/90">
                {missingSeries.length} campo(s) sem dados para {geoLabel} — muitos indicadores INE só existem por NUTS, sexo ou categoria; escolhe outro ou usa Indicadores para o recorte exacto.
              </p>
            )}
            {singleYearPanel != null && (
              <p className="mt-2 text-[11px] text-amber-400/90">
                Só há dados para {singleYearPanel} neste indicador na base — o eixo não mostra anos anteriores.
                Isto costuma ser ingestão INE incompleta (só o último ano), não falha de agrupamento no painel.
                {pinned.length > 1 && " Várias séries no mesmo ano são recortes diferentes (PVP vs embalagens, sexo, sector…), não ondas distintas."}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={`rounded px-3 py-1 text-xs ${view === "combined" ? "bg-gold/20 text-gold" : "border border-line"}`} onClick={() => setView("combined")}>Junto</button>
              <button type="button" className={`rounded px-3 py-1 text-xs ${view === "split" ? "bg-gold/20 text-gold" : "border border-line"}`} onClick={() => setView("split")}>Separado</button>
              {pinned.length >= 2 && (
                <button type="button" className={`rounded px-3 py-1 text-xs ${view === "mesh" ? "bg-gold/20 text-gold" : "border border-line"}`} onClick={() => setView("mesh")}>Malha</button>
              )}
              <button type="button" className={`rounded px-3 py-1 text-xs ${view === "table" ? "bg-gold/20 text-gold" : "border border-line"}`} onClick={() => setView("table")}>Tabela</button>
              {(view === "combined") && (
                <>
                  <button type="button" className={`rounded px-3 py-1 text-xs ${chartKind === "line" ? "bg-gold/20 text-gold" : "border border-line"}`} onClick={() => setChartKind("line")}>Linha</button>
                  <button type="button" className={`rounded px-3 py-1 text-xs ${chartKind === "bar" ? "bg-gold/20 text-gold" : "border border-line"}`} onClick={() => setChartKind("bar")}>Barras</button>
                </>
              )}
              {pinned.length > 0 && (
                <>
                  <button type="button" className="text-xs text-faint hover:text-gold" onClick={() => {
                    const f = pinned.map((p) => p.id).join(",");
                    const g = geo === "muni" && geocod ? `&geo=muni&geocod=${geocod}` : "";
                    void navigator.clipboard.writeText(`${window.location.origin}/bancada?f=${encodeURIComponent(f)}${g}`);
                  }}>Copiar link</button>
                  <button type="button" className="ml-auto text-xs text-faint hover:text-text" onClick={() => setPinned([])}>Limpar</button>
                </>
              )}
            </div>
          </Panel>

          <Panel title={
            view === "mesh" ? "Malha de relações (r sobre diferenças)"
            : view === "split" ? "Gráficos separados por série"
            : view === "table"
              ? pinned.some((p) => p.censusFamily) ? "Histórico — uma linha por ano" : "Dados alinhados por ano"
            : "Séries por ano (junto)"
          } bodyStyle={{ padding: 12 }}>
            {view === "mesh" ? (
              !mesh?.edges.length ? (
                <div className="flex h-48 items-center justify-center text-sm text-faint">
                  {pinned.length < 2 ? "Fixa pelo menos 2 campos para ver a malha." : "A calcular relações…"}
                </div>
              ) : <BancadaMesh mesh={mesh} />
            ) : !data?.series.length ? (
              <div className="flex h-48 items-center justify-center text-sm text-faint">
                {dataLoading
                  ? `A actualizar séries…${dataLoadingSlow ? " (a demorar — primeira carga pode levar alguns segundos)" : ""}`
                  : pinned.length > 0
                    ? "Sem dados para este recorte — experimenta «Melhor recorte» ou vista Tabela; em Águeda alguns valores censais são 0."
                    : geo === "muni" && !geocod
                      ? "Selecciona um município."
                      : "Adiciona campos ao painel."}
              </div>
            ) : view === "split" ? (
              <BancadaSplitCharts series={data.series} colors={LINE_COLORS} />
            ) : view === "table" ? (
              <div className="max-h-[50vh] overflow-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-faint">
                      <th className="px-2 py-1">Ano</th>
                      {data.series.map((s) => (
                        <th key={s.id} className="max-w-[12rem] truncate px-2 py-1" title={s.label}>{s.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {chartData.map((row) => (
                      <tr key={row.year} className="border-t border-line/40">
                        <td className="px-2 py-1 font-mono">{row.year}</td>
                        {data.series.map((s) => (
                          <td key={s.id} className="px-2 py-1 tabular-nums">{row[s.id] == null ? "—" : num(row[s.id] as number)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : chartEl}
            {view !== "mesh" && (
              <p className="mt-2 text-[11px] text-faint">
                Eixo: {geoLabel}.
                {pinned.some((p) => p.censusFamily) && view === "table"
                  ? " Cada linha é um ano; não criamos outro campo por ano — só uma nova linha na mesma tabela."
                  : ""}
                {dualAxis && view === "combined" ? " Duplo eixo Y quando as unidades diferem." : ""} Pista, não veredicto.
              </p>
            )}
          </Panel>

          {view !== "mesh" && geo === "pais" && pinned.length >= 2 && <CorrelatePanel pinned={pinned} />}
        </div>
      </div>
    </div></div>
  );
}
