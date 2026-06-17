// IndicadoresPage (/indicadores) — explorador do backbone estatístico (INE +
// Eurostat + BPstat, 1947–2026) e o CRUZAMENTO município: criminalidade × contratação
// da câmara × sinais. É a tese da plataforma tornada visível.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteScroll } from "../hooks/useInfiniteScroll";
import { useLazySection } from "../hooks/useLazySection";

const IND_PAGE = 60;
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { Skeleton } from "../components/Skeleton";
import { riskColor } from "../components/viz/colors";
import { MunicipioMap } from "../components/viz/MunicipioMap";
import { eur, num } from "../format";
import { getIndicatorThemes, getIndicators, getIndicatorSeries, getMunicipalCross } from "../api";
import type { Indicator, IndicatorSeries, IndicatorTheme, IndicatorValueRow, MunicipioCross } from "../types";
import { PageHead } from "../components/system/Panel";

const SOURCE_BADGE: Record<string, string> = {
  INE: "border-teal/30 bg-teal/10 text-teal",
  Eurostat: "border-gold/40 bg-gold-soft text-gold",
  BPstat: "border-[#7c9cff]/40 bg-[#7c9cff]/12 text-[#9ab0ff]",
};

/** riskColor [r,g,b,a] → css rgba. score 0–100. */
function rgbaOf(score: number): string {
  const [r, g, b, a] = riskColor(score);
  return `rgba(${r},${g},${b},${a / 255})`;
}

/** Formata o eixo Y de forma compacta (lida com ‰, M€, milhões de hab., %). */
function fmtCompact(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(0)}k`;
  return String(Math.round(v * 100) / 100);
}

function pickDefaultRegion(values: IndicatorValueRow[]): string {
  const regions = [...new Set(values.map((v) => v.region).filter(Boolean))] as string[];
  if (regions.length <= 1) return regions[0] ?? "";
  const pt = regions.find((r) => /^portugal$/i.test(r.trim()));
  if (pt) return pt;
  const counts = new Map<string, number>();
  for (const v of values) if (v.region) counts.set(v.region, (counts.get(v.region) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? regions[0];
}
function pickDefaultCategory(values: IndicatorValueRow[]): string {
  const cats = [...new Set(values.map((v) => v.category))];
  if (cats.includes("Total")) return "Total";
  if (cats.includes("")) return "";
  return cats[0] ?? "";
}

// ── gráfico de série temporal ───────────────────────────────────────────────

function SeriesChart({ series, region, category }: { series: IndicatorSeries; region: string; category: string }) {
  const data = useMemo(
    () =>
      series.values
        .filter((v) => (!region || v.region === region) && v.category === category && v.value != null && v.period)
        .sort((a, b) => a.period.localeCompare(b.period))
        .map((v) => ({ period: v.period, value: v.value as number })),
    [series, region, category],
  );
  if (!data.length) return <div className="flex h-[280px] items-center justify-center text-sm text-faint">Sem dados para esta seleção.</div>;
  const unit = series.indicator.unit ?? "";
  return (
    <div style={{ width: "100%", height: 300 }}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 10, right: 18, bottom: 4, left: 6 }}>
          <CartesianGrid stroke="#262c38" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="period" tick={{ fill: "#6a7180", fontSize: 11 }} stroke="#262c38" minTickGap={32} tickFormatter={(p: string) => p.slice(0, 4)} />
          <YAxis tick={{ fill: "#6a7180", fontSize: 11 }} stroke="#262c38" width={54} tickFormatter={fmtCompact} />
          <Tooltip
            cursor={{ stroke: "#d8a64a", strokeWidth: 1, strokeDasharray: "3 3" }}
            contentStyle={{ background: "#14181f", border: "1px solid #262c38", borderRadius: 8, fontSize: 12 }}
            labelStyle={{ color: "#8a93a5" }}
            formatter={(v: number) => [`${num(v)}${unit ? ` ${unit}` : ""}`, series.indicator.name.slice(0, 40)]}
          />
          <Line type="monotone" dataKey="value" stroke="#d8a64a" strokeWidth={2} dot={false} isAnimationActive={false} activeDot={{ r: 4, fill: "#d8a64a" }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── painel do cruzamento município ───────────────────────────────────────────

type CrossSort = "crime" | "spend" | "signals";

function CrossPanel({ rows }: { rows: MunicipioCross[] }) {
  const [sort, setSort] = useState<CrossSort>("crime");
  const [onlyFlagged, setOnlyFlagged] = useState(true);
  const maxCrime = useMemo(() => Math.max(1, ...rows.map((r) => r.crimeRate ?? 0)), [rows]);

  const shown = useMemo(() => {
    let r = rows.filter((x) => x.crimeRate != null);
    if (onlyFlagged) r = r.filter((x) => x.flag);
    const key: Record<CrossSort, (m: MunicipioCross) => number> = {
      crime: (m) => m.crimeRate ?? 0,
      spend: (m) => m.contractTotal,
      signals: (m) => m.signalCount,
    };
    return [...r].sort((a, b) => key[sort](b) - key[sort](a)).slice(0, 60);
  }, [rows, sort, onlyFlagged]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-[10px] uppercase tracking-wider text-faint">Ordenar</span>
        {([["crime", "Criminalidade"], ["spend", "€ adjudicado"], ["signals", "Sinais"]] as [CrossSort, string][]).map(([k, lbl]) => (
          <button
            key={k}
            onClick={() => setSort(k)}
            className={`rounded-md border px-2 py-1 text-[11px] transition ${sort === k ? "border-gold/40 bg-gold-soft text-gold" : "border-line text-muted hover:text-text"}`}
          >
            {lbl}
          </button>
        ))}
        <label className="ml-2 flex cursor-pointer items-center gap-1.5 text-[11px] text-muted">
          <input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} className="accent-flag" />
          só sinalizados
        </label>
        <span className="ml-auto font-mono text-[10px] text-faint tnum">{shown.length} concelhos</span>
      </div>

      <div className="space-y-1.5">
        {shown.map((m) => {
          const pct = Math.min(100, ((m.crimeRate ?? 0) / maxCrime) * 100);
          return (
            <div key={m.concelho} className="flex items-center gap-3 rounded-md border border-line/60 bg-surface/40 px-3 py-2">
              <span className="w-36 shrink-0 truncate text-xs text-text" title={m.concelho}>
                {m.flag && <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-flag align-middle" aria-hidden />}
                {m.concelho}
              </span>
              <div className="flex h-2 flex-1 overflow-hidden rounded-full bg-ink-2">
                <span className="h-full rounded-full transition-all" style={{ width: `${Math.max(2, pct)}%`, background: rgbaOf(pct) }} />
              </div>
              <span className="w-16 shrink-0 text-right font-mono text-[11px] text-muted tnum" title="taxa de criminalidade (‰)">{(m.crimeRate ?? 0).toFixed(1)}‰</span>
              <span className="hidden w-24 shrink-0 text-right font-mono text-[11px] text-faint tnum sm:inline" title="valor adjudicado pela câmara">{eur(m.contractTotal)}</span>
              <span className="hidden w-14 shrink-0 text-right font-mono text-[11px] text-faint tnum md:inline" title="% em ajuste direto">{m.ajustePct}%</span>
              <span
                className={`w-7 shrink-0 text-right font-mono text-[11px] tnum ${m.signalCount > 0 ? "text-gold" : "text-faint"}`}
                title="sinais associados à câmara"
              >
                {m.signalCount}
              </span>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-faint">
        Sinalizado = criminalidade no terço superior <span className="text-muted">E</span> (ajuste direto ≥60% <span className="text-muted">ou</span> sinais ativos).
        Indício de cruzamento para investigação — <span className="text-muted">nunca</span> um veredicto. Criminalidade: INE (‰, último ano). Contratação: Portal BASE.
      </p>
    </div>
  );
}

// ── página ───────────────────────────────────────────────────────────────────

const DEFAULT_INDICATOR_ID = "bpstat:12562584";

export function IndicadoresPage() {
  const [themes, setThemes] = useState<IndicatorTheme[]>([]);
  const [inds, setInds] = useState<Indicator[]>([]);
  const [theme, setTheme] = useState<string>("");
  const [selId, setSelId] = useState<string>(DEFAULT_INDICATOR_ID);
  const [series, setSeries] = useState<IndicatorSeries | null>(null);
  const [region, setRegion] = useState<string>("");
  const [category, setCategory] = useState<string>("");
  const [cross, setCross] = useState<MunicipioCross[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [loadingCross, setLoadingCross] = useState(false);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const [indOffset, setIndOffset] = useState(0);
  const [indHasMore, setIndHasMore] = useState(false);
  const catalogRef = useRef<HTMLDivElement>(null);
  const { ref: crossRef, visible: crossVisible } = useLazySection<HTMLDivElement>();

  useEffect(() => {
    getIndicatorThemes().then((th) => {
      setThemes(th);
      setLoadingCatalog(false);
    }).catch(() => setLoadingCatalog(false));
  }, []);

  const fetchIndPage = useCallback(async (offset: number, append: boolean) => {
    const limit = theme ? 120 : IND_PAGE;
    setLoadingCatalog(true);
    try {
      const list = await getIndicators({ theme: theme || undefined, limit, offset });
      setInds((prev) => {
        if (!append) return list;
        const seen = new Set(prev.map((p) => p.id));
        return [...prev, ...list.filter((i) => !seen.has(i.id))];
      });
      setIndHasMore(list.length >= limit);
      setIndOffset(offset + limit);
    } finally {
      setLoadingCatalog(false);
    }
  }, [theme]);

  useEffect(() => {
    setIndOffset(0);
    void fetchIndPage(0, false);
  }, [fetchIndPage]);

  const loadMoreInds = useCallback(() => {
    if (loadingCatalog || !indHasMore) return;
    void fetchIndPage(indOffset, true);
  }, [loadingCatalog, indHasMore, indOffset, fetchIndPage]);

  useInfiniteScroll(catalogRef, loadMoreInds, indHasMore && !loadingCatalog);

  useEffect(() => {
    if (!crossVisible) return;
    let live = true;
    setLoadingCross(true);
    getMunicipalCross({ limit: 150 }).then((cr) => {
      if (!live) return;
      setCross(cr);
      setLoadingCross(false);
    }).catch(() => { if (live) setLoadingCross(false); });
    return () => { live = false; };
  }, [crossVisible]);

  // Carrega a série do indicador selecionado e escolhe região/categoria por omissão.
  useEffect(() => {
    if (!selId) return;
    let live = true;
    setLoadingSeries(true);
    getIndicatorSeries(selId).then((s) => {
      if (!live) return;
      setSeries(s);
      if (s) {
        setRegion(pickDefaultRegion(s.values));
        setCategory(pickDefaultCategory(s.values));
      }
      setLoadingSeries(false);
    });
    return () => {
      live = false;
    };
  }, [selId]);

  const totalIndicators = useMemo(() => themes.reduce((n, t) => n + t.count, 0), [themes]);
  const sel = series?.indicator;
  const regions = useMemo(() => (series ? ([...new Set(series.values.map((v) => v.region).filter(Boolean))] as string[]).sort() : []), [series]);
  const categories = useMemo(() => (series ? [...new Set(series.values.map((v) => v.category))] : []), [series]);

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Análise / Indicadores" title="Indicadores & Cruzamento"
        desc="Séries históricas (1947–2026) por concelho/região, cruzadas com a contratação pública — o backbone que liga corrupção a contexto socioeconómico."
        right={<span className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{totalIndicators || "…"} indicadores · INE · Eurostat · BPstat</span>} />

        {/* ─── Explorador de indicadores ───────────────────────────────────── */}
        <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
          {/* Catálogo */}
          <div className="card p-4">
            <div className="mb-3 flex flex-wrap gap-1.5">
              <button
                onClick={() => setTheme("")}
                className={`rounded-md border px-2 py-1 text-[11px] transition ${theme === "" ? "border-gold/40 bg-gold-soft text-gold" : "border-line text-muted hover:text-text"}`}
              >
                Todos
              </button>
              {themes.map((t) => (
                <button
                  key={t.theme}
                  onClick={() => setTheme(t.theme === theme ? "" : t.theme)}
                  className={`rounded-md border px-2 py-1 text-[11px] transition ${theme === t.theme ? "border-gold/40 bg-gold-soft text-gold" : "border-line text-muted hover:text-text"}`}
                >
                  {t.theme} <span className="text-faint">{t.count}</span>
                </button>
              ))}
            </div>
            <div ref={catalogRef} className="max-h-[420px] space-y-1 overflow-y-auto pr-1">
              {loadingCatalog && inds.length === 0 ? (
                Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)
              ) : (
                inds.map((i) => (
                  <button
                    key={i.id}
                    onClick={() => setSelId(i.id)}
                    className={`flex w-full flex-col items-start gap-0.5 rounded-md border px-2.5 py-2 text-left transition ${
                      selId === i.id ? "border-gold/40 bg-gold-soft/40" : "border-transparent hover:border-line hover:bg-surface-2/60"
                    }`}
                  >
                    <span className="line-clamp-2 text-xs text-text">{i.name}</span>
                    <span className="flex items-center gap-1.5">
                      <span className={`rounded border px-1 py-0.5 text-[9px] uppercase tracking-wider ${SOURCE_BADGE[i.source] ?? "border-line text-faint"}`}>{i.source}</span>
                      {i.geoLevel && <span className="text-[9px] text-faint">{i.geoLevel}</span>}
                    </span>
                  </button>
                ))
              )}
              {indHasMore && <div data-infinite-sentinel className="h-1" />}
              {loadingCatalog && inds.length > 0 && <div className="py-2 text-center text-[10px] text-faint">A carregar mais…</div>}
            </div>
          </div>

          {/* Série */}
          <div className="card p-4">
            {loadingSeries || !sel ? (
              <Skeleton className="h-[300px] w-full" />
            ) : (
              <>
                <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h2 className="text-sm font-medium text-text">{sel.name}</h2>
                    <p className="text-[11px] text-faint">
                      {sel.source} · {sel.periodicity ?? "—"} · até {sel.lastPeriod ?? "—"}
                      {sel.sourceUrl && (
                        <>
                          {" · "}
                          <a href={sel.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-muted underline hover:text-gold">
                            fonte ↗
                          </a>
                        </>
                      )}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {regions.length > 1 && (
                      <select
                        value={region}
                        onChange={(e) => setRegion(e.target.value)}
                        className="rounded-md border border-line bg-ink px-2 py-1 text-[11px] text-muted"
                      >
                        {regions.map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    )}
                    {categories.length > 1 && (
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className="rounded-md border border-line bg-ink px-2 py-1 text-[11px] text-muted"
                      >
                        {categories.map((c) => (
                          <option key={c} value={c}>{c || "—"}</option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
                <SeriesChart series={series!} region={region} category={category} />
              </>
            )}
          </div>
        </div>

        {/* ─── Cruzamento município ─────────────────────────────────────────── */}
        <div ref={crossRef} className="mt-6 card p-4">
          <div className="mb-1 flex items-center gap-2">
            <span className="inline-block h-2 w-2 rounded-full bg-flag" aria-hidden />
            <h2 className="text-sm font-medium text-text">Cruzamento município — criminalidade × contratação da câmara</h2>
          </div>
          {loadingCross ? (
            <div className="mt-3 space-y-1.5">{Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}</div>
          ) : (
            <>
              <div className="mb-4 mt-3">
                <MunicipioMap rows={cross} />
              </div>
              <CrossPanel rows={cross} />
            </>
          )}
        </div>
    </div></div>
  );
}
