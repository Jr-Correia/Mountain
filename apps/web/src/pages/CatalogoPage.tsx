// CatalogoPage (/catalogo) — "que dados temos". Taxonomia navegável:
//  · Estatísticas (INE/PORDATA): tema → subtema → indicador → dimensões (sexo/idade → homens/mulheres/grupos).
//  · Tabelas da plataforma: cada tabela com descrição, campos/colunas e nº de linhas.

import { useEffect, useMemo, useState } from "react";
import { Skeleton } from "../components/Skeleton";
import { num } from "../format";
import { PageHead } from "../components/system/Panel";
import {
  getCatalogThemes, getCatalogTheme, getIndicatorDims, getDatasetCatalog,
  type CatalogTheme, type CatalogIndicator, type IndicatorDims, type DatasetInfo,
} from "../api";

function compact(n: number): string {
  if (n < 0) return "—";
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}k`;
  return String(n);
}

// ── Aba Estatísticas (INE) ───────────────────────────────────────────────────

function DimsInline({ varcd }: { varcd: string }) {
  const [d, setD] = useState<IndicatorDims | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let live = true;
    getIndicatorDims(varcd).then((x) => { if (live) { setD(x); setLoading(false); } });
    return () => { live = false; };
  }, [varcd]);

  if (loading) return <div className="px-3 py-2 text-[11px] text-faint">a carregar dimensões…</div>;
  if (!d) return <div className="px-3 py-2 text-[11px] text-faint">sem detalhe.</div>;
  if (!d.ingested) return <div className="px-3 py-2 text-[11px] text-faint">indicador catalogado mas ainda não ingerido (corre a drenagem para ver as dimensões).</div>;

  return (
    <div className="space-y-2 border-t border-line/60 bg-ink/40 px-3 py-2.5">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-faint">
        <span>{num(d.regions)} regiões</span>
        {d.periodRange.from && <span>{d.periodRange.from}–{d.periodRange.to}</span>}
        {d.dimensions.length > 0 && <span>{d.dimensions.length} dimensão(ões)</span>}
      </div>
      {d.categories.length > 0 ? (
        <div>
          <div className="mb-1 text-[10px] uppercase tracking-wider text-faint">Subcategorias / valores observados</div>
          <div className="flex flex-wrap gap-1">
            {d.categories.slice(0, 80).map((c) => (
              <span key={c} className="rounded border border-line bg-surface/50 px-1.5 py-0.5 text-[11px] text-muted">{c}</span>
            ))}
            {d.categories.length > 80 && <span className="px-1 text-[11px] text-faint">+{d.categories.length - 80}</span>}
          </div>
        </div>
      ) : (
        <div className="text-[11px] text-faint">Sem subcategorias (série simples por região/período).</div>
      )}
    </div>
  );
}

function IneTab() {
  const [themes, setThemes] = useState<CatalogTheme[]>([]);
  const [theme, setTheme] = useState<string>("");
  const [inds, setInds] = useState<CatalogIndicator[]>([]);
  const [loadingT, setLoadingT] = useState(true);
  const [loadingI, setLoadingI] = useState(false);
  const [openSub, setOpenSub] = useState<Set<string>>(new Set());
  const [openInd, setOpenInd] = useState<string>("");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");

  useEffect(() => {
    getCatalogThemes().then((t) => {
      setThemes(t); setLoadingT(false);
      if (t[0]) setTheme(t[0].theme);
    });
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (!theme) return;
    let live = true;
    setLoadingI(true); setOpenInd("");
    getCatalogTheme(theme, { q: debouncedQ || undefined, limit: 200 }).then((d) => {
      if (!live) return;
      setInds(d); setLoadingI(false);
      setOpenSub(new Set());
    });
    return () => { live = false; };
  }, [theme, debouncedQ]);

  const subgroups = useMemo(() => {
    const m = new Map<string, CatalogIndicator[]>();
    for (const i of inds) { const a = m.get(i.subtheme) ?? []; a.push(i); m.set(i.subtheme, a); }
    return [...m.entries()];
  }, [inds]);

  return (
    <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
      {/* Temas */}
      <div className="card p-3">
        <div className="mb-2 px-1 text-[10px] uppercase tracking-wider text-faint">Temas ({themes.length})</div>
        <div className="max-h-[600px] space-y-1 overflow-y-auto pr-1">
          {loadingT ? Array.from({ length: 12 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />) :
            themes.map((t) => (
              <button key={t.theme} onClick={() => setTheme(t.theme)}
                className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition ${theme === t.theme ? "border-gold/40 bg-gold-soft text-gold" : "border-transparent text-muted hover:border-line hover:bg-surface-2/60"}`}>
                <span className="truncate">{t.theme}</span>
                <span className="shrink-0 font-mono text-[10px] tnum text-faint">{t.ingested}/{t.indicators}</span>
              </button>
            ))}
        </div>
      </div>

      {/* Subtemas → indicadores → dimensões */}
      <div className="card p-4">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="text-sm font-medium text-text">{theme || "—"}</h2>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="filtrar indicador…"
            className="ml-auto w-48 rounded-md border border-line bg-ink px-2 py-1 text-[11px] text-muted placeholder:text-faint" />
        </div>
        {loadingI ? (
          <div className="space-y-2">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-9 w-full" />)}</div>
        ) : (
          <div className="max-h-[640px] space-y-2 overflow-y-auto pr-1">
            {subgroups.map(([sub, list]) => {
              const open = openSub.has(sub);
              return (
                <div key={sub} className="overflow-hidden rounded-md border border-line/70">
                  <button onClick={() => setOpenSub((s) => { const n = new Set(s); n.has(sub) ? n.delete(sub) : n.add(sub); return n; })}
                    className="flex w-full items-center justify-between gap-2 bg-surface/50 px-3 py-2 text-left transition hover:bg-surface-2/60">
                    <span className="text-xs font-medium text-text"><span className="mr-1.5 inline-block w-3 text-faint">{open ? "▾" : "▸"}</span>{sub}</span>
                    <span className="font-mono text-[10px] tnum text-faint">{list.length}</span>
                  </button>
                  {open && (
                    <div className="divide-y divide-line/40">
                      {list.map((i) => (
                        <div key={i.varcd}>
                          <button onClick={() => setOpenInd(openInd === i.varcd ? "" : i.varcd)}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left transition hover:bg-surface/40">
                            <span className={`inline-block h-1.5 w-1.5 shrink-0 rounded-full ${i.ingested ? "bg-teal" : "bg-line"}`} title={i.ingested ? "ingerido" : "catalogado (não ingerido)"} />
                            <span className="line-clamp-1 flex-1 text-[12px] text-muted">{i.title}</span>
                            {i.geoLevel && <span className="shrink-0 text-[9px] text-faint">{i.geoLevel}</span>}
                            <span className="shrink-0 font-mono text-[9px] tnum text-faint">{i.varcd}</span>
                          </button>
                          {openInd === i.varcd && <DimsInline varcd={i.varcd} />}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {subgroups.length === 0 && <div className="py-8 text-center text-sm text-faint">Sem indicadores para o filtro.</div>}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Aba Tabelas ──────────────────────────────────────────────────────────────

function DatasetsTab() {
  const [data, setData] = useState<{ groups: string[]; datasets: DatasetInfo[] }>({ groups: [], datasets: [] });
  const [loading, setLoading] = useState(true);
  useEffect(() => { getDatasetCatalog().then((d) => { setData(d); setLoading(false); }); }, []);

  if (loading) return <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 9 }).map((_, i) => <Skeleton key={i} className="h-40 w-full" />)}</div>;

  return (
    <div className="space-y-6">
      {data.groups.map((g) => (
        <div key={g}>
          <div className="mb-2 text-[11px] uppercase tracking-wider text-faint">{g}</div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {data.datasets.filter((d) => d.group === g).map((d) => (
              <div key={d.table} className="card flex flex-col gap-2 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-[13px] font-medium text-text">{d.label}</h3>
                    <code className="text-[10px] text-faint">{d.table}</code>
                  </div>
                  <span className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[11px] tnum ${d.rows > 0 ? "border-teal/30 bg-teal/10 text-teal" : "border-line text-faint"}`} title="linhas">
                    {compact(d.rows)}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-muted">{d.desc}</p>
                <div className="flex flex-wrap gap-1">
                  {d.columns.map((c) => (
                    <span key={c.name} className="rounded border border-line/70 bg-surface/40 px-1.5 py-0.5 text-[10px] text-faint" title={c.type}>{c.name}</span>
                  ))}
                </div>
                <div className="mt-auto pt-1 text-[10px] text-faint">↔ liga por <span className="text-muted">{d.joinKeys}</span></div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Página ───────────────────────────────────────────────────────────────────

export function CatalogoPage() {
  const [tab, setTab] = useState<"ine" | "tabelas">("ine");
  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Estado / Catálogo" title="Catálogo de Dados"
        desc="Tudo o que a plataforma tem: as estatísticas do INE/PORDATA por tema → subtema → indicador → dimensões (ex.: população por sexo e idade), e o inventário de tabelas com os respetivos campos."
        right={
          <div className="flex gap-1">
            {([["ine", "Estatísticas"], ["tabelas", "Tabelas"]] as [typeof tab, string][]).map(([k, lbl]) => (
              <button key={k} onClick={() => setTab(k)}
                className={`rounded-md border px-2.5 py-1 text-[11px] transition ${tab === k ? "border-gold/40 bg-gold-soft text-gold" : "border-line text-muted hover:text-text"}`}>{lbl}</button>
            ))}
          </div>
        } />
      {tab === "ine" ? <IneTab /> : <DatasetsTab />}
    </div></div>
  );
}
