import type { SearchResult, Contract, ProcedureStat, Signal, Graph, MunicipalityImpact, ForecastPoint, Coalition, EventRecord, EventStat, EntityResult, Entity, EntityContracts, Strategy, IngestStatus, Indicator, IndicatorSeries, IndicatorTheme, MunicipioCross, Lead, LeadSummary, CountrySerie, RelateResult, LensSummary, LensKpiResult, DiscoveryRow, WorkbenchFieldRef, WorkbenchComposeResult, WorkbenchMunicipio, WorkbenchMeshResult } from "./types";
const BASE = "/api";

/** Parse JSON com erro legível quando a resposta não é OK ou vem vazia.
 *  Sem isto, uma API em baixo (o proxy do Vite devolve 500 sem corpo) aparece
 *  como o críptico "Unexpected end of JSON input" do .json() nativo. */
async function asJson<T>(r: Response, what: string): Promise<T> {
  if (!r.ok) {
    const detail = (await r.text().catch(() => "")).trim();
    throw new Error(`${what}: API respondeu ${r.status}${detail ? ` — ${detail.slice(0, 200)}` : " (sem resposta — a API está a correr?)"}`);
  }
  const text = await r.text();
  if (!text) throw new Error(`${what}: resposta vazia da API (a API está a correr?)`);
  return JSON.parse(text) as T;
}

export async function searchContracts(params: Record<string, string>): Promise<SearchResult> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "")).toString();
  const r = await fetch(`${BASE}/contracts?${qs}`);
  return r.json();
}
export async function getContract(id: string): Promise<Contract> {
  const r = await fetch(`${BASE}/contracts/${id}`);
  return r.json();
}
export interface Amendment {
  id: string; contractId: string; reason: string | null; actType: string | null;
  amendmentDate: string | null; publicationDate: string | null;
  alteredPrice: number | null; executionDeadline: number | null; year: number | null;
}
export async function getContractAmendments(id: string): Promise<Amendment[]> {
  const r = await fetch(`${BASE}/contracts/${encodeURIComponent(id)}/amendments`);
  return r.json();
}
export interface Announcement {
  id: string; nAnuncio: string | null; entityName: string | null; description: string | null;
  typeAct: string | null; procedureModel: string | null; basePrice: number | null;
  submissionDeadlineDays: number | null; publicationDate: string | null; deadlineDate: string | null; url: string | null;
}
export async function getAnnouncementByNumber(n: string, nif?: string): Promise<Announcement[]> {
  const qs = `n=${encodeURIComponent(n)}${nif ? `&nif=${encodeURIComponent(nif)}` : ""}`;
  const r = await fetch(`${BASE}/announcements/by-number?${qs}`);
  return r.json();
}
export async function getStats(params: Record<string, string>): Promise<ProcedureStat[]> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "")).toString();
  const r = await fetch(`${BASE}/contracts/stats?${qs}`);
  return r.json();
}
export async function searchEntities(params: Record<string, string>): Promise<EntityResult> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "")).toString();
  const r = await fetch(`${BASE}/entities?${qs}`);
  return r.json();
}
export async function getEntity(id: string): Promise<Entity> {
  const r = await fetch(`${BASE}/entities/${encodeURIComponent(id)}`);
  return r.json();
}
export async function getEntityContracts(id: string): Promise<EntityContracts> {
  const r = await fetch(`${BASE}/entities/${encodeURIComponent(id)}/contracts`);
  return r.json();
}
export async function getEntitySignals(id: string): Promise<Signal[]> {
  const r = await fetch(`${BASE}/entities/${encodeURIComponent(id)}/signals`);
  return r.json();
}
export async function getSignals(): Promise<Signal[]> {
  const r = await fetch(`${BASE}/signals`);
  return r.json();
}
export async function getStrategies(): Promise<Strategy[]> {
  const r = await fetch(`${BASE}/signals/strategies`);
  return r.json();
}
export async function getLeads(): Promise<Lead[]> {
  return asJson<Lead[]>(await fetch(`${BASE}/leads`), "leads");
}
export async function getLeadsSummary(): Promise<LeadSummary[]> {
  return asJson<LeadSummary[]>(await fetch(`${BASE}/leads/summary`), "leads/summary");
}
export async function getEntityLeads(id: string): Promise<Lead[]> {
  return asJson<Lead[]>(await fetch(`${BASE}/leads/entity/${encodeURIComponent(id)}`), "leads/entity");
}
export async function getSignalSummary(): Promise<{ type: string; count: number; totalValue: number }[]> {
  const r = await fetch(`${BASE}/signals/summary`);
  return r.json();
}
export interface GlobalSearchResult {
  entities: { id: string; nif: string | null; name: string; numContracts: number }[];
  contracts: { id: string; object: string | null; authority: string | null; contractor: string | null; value: number | null; date: string | null }[];
}
export async function globalSearch(q: string): Promise<GlobalSearchResult> {
  const r = await fetch(`${BASE}/search?q=${encodeURIComponent(q)}`);
  return r.json();
}
export async function getIngestStatus(): Promise<IngestStatus> {
  const r = await fetch(`${BASE}/ingest/status`);
  return r.json();
}
export async function getGraph(): Promise<Graph> {
  const r = await fetch(`${BASE}/graph`);
  return r.json();
}
export interface ExploreNode { id: string; label: string; type: "empresa" | "entidade"; sector: string; value: number; count: number; flagged: boolean; x?: number; y?: number; }
export interface ExploreLink { source: string; target: string; value: number; }
export interface ExploreGraph { nodes: ExploreNode[]; links: ExploreLink[]; sectors: string[]; }
/** Grafo denso para exploração (rede): nós já posicionados pelo servidor (FA2). */
export async function getExploreGraph(opts: { limit?: number } = {}): Promise<ExploreGraph> {
  // no-store: a resposta é servida da cache do servidor (instantânea) e evita que o
  // browser sirva um payload antigo (ex.: sem x,y) quando a forma dos dados muda.
  const qs = opts.limit ? `?limit=${opts.limit}` : "";
  const r = await fetch(`${BASE}/graph/explore${qs}`, { cache: "no-store" });
  return r.json();
}

/** Vizinhança de qualquer entidade (das 207k) via /network/ego — não só as do grafo global. */
export async function getNetworkEgo(node: string, depth = 2): Promise<Graph> {
  const r = await fetch(`${BASE}/network/ego?node=${encodeURIComponent(node)}&depth=${depth}`);
  if (!r.ok) return { nodes: [], links: [] };
  const d = await r.json();
  return {
    nodes: (d.nodes ?? []).map((n: any) => ({ ...n, flagged: !!n.flagged })),
    links: (d.links ?? []).map((l: any) => ({ ...l, flagged: false })),
  };
}
export async function getSociety(): Promise<MunicipalityImpact[]> {
  const r = await fetch(`${BASE}/society`);
  return r.json();
}
export async function getForecast(): Promise<ForecastPoint[]> {
  const r = await fetch(`${BASE}/society/forecast`);
  return r.json();
}

// ── Fase D: estado / cobertura ────────────────────────────────────────────
export type Led = "ok" | "warn" | "error";
export interface SourceHealthRow {
  source: string;
  recordCount: number;
  lastRun: { startedAt: string | null; finishedAt: string | null; status: string | null; recordsUpserted: number | null } | null;
}
export interface IngestRunRow {
  id: number;
  source: string;
  started_at: string | null;
  finished_at: string | null;
  records_seen: number | null;
  records_upserted: number | null;
  status: string | null;
  error: string | null;
}
export interface CoverageData {
  totals: { contracts: number; withoutDate: number; entities: number; withNif: number; authorities: number; contractors: number };
  byYear: { year: number; count: number; totalValue: number }[];
  sources: SourceHealthRow[];
  runs: IngestRunRow[];
  freshness: { lastIngest: string | null; hours: number | null };
  status: { api: Led; cache: Led; data: Led };
  cacheBackend: "redis" | "memory";
}
export async function getCoverage(): Promise<CoverageData> {
  const r = await fetch(`${BASE}/coverage`);
  return r.json();
}
export interface DistrictCoverage { district: string; count: number; spending: number; ajusteShare: number }
export async function getCoverageMap(): Promise<{ byDistrict: DistrictCoverage[] }> {
  const r = await fetch(`${BASE}/coverage/map`);
  return r.json();
}
export async function getCoalitions(): Promise<Coalition[]> {
  const r = await fetch(`${BASE}/coalitions`);
  return r.json();
}
export async function getEvents(params: Record<string, string> = {}): Promise<EventRecord[]> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "")).toString();
  const r = await fetch(`${BASE}/events?${qs}`);
  return r.json();
}
export async function getEventStats(): Promise<EventStat[]> {
  const r = await fetch(`${BASE}/events/stats`);
  return r.json();
}
export interface RiskRegion { region: string; score: number; count: number; recentCount: number; lastYear: number | null; }
/** Índice de risco por região (0-100) para um tipo de evento (sismo, incêndio…). EXPERIMENTAL. */
export async function getRiskRegions(type: string): Promise<RiskRegion[]> {
  const r = await fetch(`${BASE}/risk/regions?type=${encodeURIComponent(type)}`);
  if (!r.ok) return [];
  return r.json();
}

// ── Indicadores estatísticos (INE / Eurostat / BPstat) + cruzamento municipal ──
export async function getIndicatorThemes(): Promise<IndicatorTheme[]> {
  const r = await fetch(`${BASE}/indicators/themes`);
  if (!r.ok) return [];
  return r.json();
}
export async function getIndicators(params: {
  theme?: string; source?: string; q?: string; limit?: number; offset?: number;
} = {}): Promise<Indicator[]> {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)]),
  ).toString();
  const r = await fetch(`${BASE}/indicators${qs ? `?${qs}` : ""}`);
  if (!r.ok) return [];
  return r.json();
}
/** Série de um indicador. O id contém ":" (ex. "ine:0008074") — caminho válido sem encode. */
export async function getIndicatorSeries(
  id: string,
  params: { region?: string; from?: string; to?: string } = {},
): Promise<IndicatorSeries | null> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  const r = await fetch(`${BASE}/indicators/${id}${qs ? `?${qs}` : ""}`);
  if (!r.ok) return null;
  return r.json();
}
export async function getMunicipalCross(): Promise<MunicipioCross[]> {
  const r = await fetch(`${BASE}/municipios/cross`);
  if (!r.ok) return [];
  return r.json();
}

// ── Motor "Pergunta aos Dados" ──────────────────────────────────────────────
export interface AskSource { kind: string; id: string; label: string; href?: string; meta?: Record<string, unknown>; }
export interface AskViz { kind: "timeline" | "bar" | "map" | "network" | "table" | "kpi"; data: unknown; encoding?: Record<string, unknown>; }
export interface AskResult {
  question: string; narrative: string; capabilityId: string | null;
  summary: unknown; sources: AskSource[]; viz: AskViz; notes?: string[];
  unanswerable?: { reason: string };
  suggestions?: string[];
  presentation?: { html: string };
}
export interface AskJobResponse {
  jobId: string; status: "pending" | "running" | "done" | "failed";
  result?: AskResult | null; error?: string | null; cached?: boolean;
}
export interface AskCapability { id: string; description: string; examples: string[]; }

export async function askQuestion(question: string, noCache = false): Promise<AskJobResponse> {
  const r = await fetch(`${BASE}/ask`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question, noCache }),
  });
  return asJson(r, "Perguntar");
}
export async function getAsk(jobId: string): Promise<AskJobResponse> {
  const r = await fetch(`${BASE}/ask/${jobId}`);
  return asJson(r, "Estado da pergunta");
}
export async function getAskCapabilities(): Promise<AskCapability[]> {
  const r = await fetch(`${BASE}/ask/capabilities`);
  return asJson(r, "Capacidades");
}

// ── Catálogo de dados (/catalogo) ───────────────────────────────────────────
export interface CatalogTheme { theme: string; subthemes: number; indicators: number; ingested: number }
export interface CatalogIndicator { varcd: string; title: string; subtheme: string; geoLevel: string | null; periodicity: string | null; lastPeriod: string | null; valueCount: number | null; ingested: boolean }
export interface IndicatorDims { varcd: string; ingested: boolean; regions: number; periodRange: { from: string | null; to: string | null }; dimensions: string[]; categories: string[] }
export interface DatasetColumn { name: string; type: string }
export interface DatasetInfo { table: string; label: string; group: string; desc: string; joinKeys: string; rows: number; columns: DatasetColumn[] }

export async function getCatalogThemes(): Promise<CatalogTheme[]> {
  const r = await fetch(`${BASE}/catalog/themes`);
  if (!r.ok) return [];
  return r.json();
}
export async function getCatalogTheme(theme: string): Promise<CatalogIndicator[]> {
  const r = await fetch(`${BASE}/catalog/theme/${encodeURIComponent(theme)}`);
  if (!r.ok) return [];
  return r.json();
}
export async function getIndicatorDims(varcd: string): Promise<IndicatorDims | null> {
  const r = await fetch(`${BASE}/catalog/dims/${varcd}`);
  if (!r.ok) return null;
  return r.json();
}
export async function getDatasetCatalog(): Promise<{ groups: string[]; datasets: DatasetInfo[] }> {
  const r = await fetch(`${BASE}/catalog/datasets`);
  if (!r.ok) return { groups: [], datasets: [] };
  return r.json();
}

export async function getRelateSeries(): Promise<CountrySerie[]> {
  return asJson<CountrySerie[]>(await fetch(`${BASE}/relate/series`), "séries");
}
export async function getRelate(x: string, y: string): Promise<RelateResult> {
  const qs = `x=${encodeURIComponent(x)}&y=${encodeURIComponent(y)}`;
  return asJson<RelateResult>(await fetch(`${BASE}/relate?${qs}`), "relação");
}

export async function getLenses(): Promise<LensSummary[]> {
  return asJson<LensSummary[]>(await fetch(`${BASE}/lenses`), "lentes");
}
export async function getLensKpis(id: string): Promise<LensKpiResult> {
  return asJson<LensKpiResult>(await fetch(`${BASE}/lenses/${encodeURIComponent(id)}`), "KPIs da lente");
}

export async function getDiscoveries(): Promise<DiscoveryRow[]> {
  return asJson<DiscoveryRow[]>(await fetch(`${BASE}/discoveries`), "descobertas");
}

export async function getWorkbenchThemes(params: { geo?: "pais" | "muni"; geocod?: string } = {}): Promise<{ theme: string; count: number }[]> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  return asJson(await fetch(`${BASE}/workbench/themes${qs ? `?${qs}` : ""}`), "temas bancada");
}

export async function getWorkbenchFields(params: {
  theme?: string; q?: string; geo?: "pais" | "muni"; geocod?: string;
  limit?: number; offset?: number; ids?: string[];
} = {}): Promise<WorkbenchFieldRef[]> {
  const entries: [string, string][] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v == null || v === "") continue;
    if (k === "ids" && Array.isArray(v)) entries.push(["ids", v.join(",")]);
    else entries.push([k, String(v)]);
  }
  const qs = new URLSearchParams(entries).toString();
  return asJson(await fetch(`${BASE}/workbench/fields${qs ? `?${qs}` : ""}`), "campos bancada");
}

export async function getWorkbenchMunicipios(q: string): Promise<WorkbenchMunicipio[]> {
  const qs = new URLSearchParams({ q }).toString();
  return asJson(await fetch(`${BASE}/workbench/municipios?${qs}`), "municípios");
}

export async function composeWorkbench(
  fields: string[],
  opts: { geo?: "pais" | "muni"; geocod?: string } = {},
): Promise<WorkbenchComposeResult> {
  const r = await fetch(`${BASE}/workbench/compose`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ fields, ...opts }),
  });
  return asJson(r, "compor bancada");
}

export async function getWorkbenchMesh(
  fields: string[],
  opts: { geo?: "pais" | "muni"; geocod?: string } = {},
): Promise<WorkbenchMeshResult> {
  const r = await fetch(`${BASE}/workbench/mesh`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ fields, ...opts }),
  });
  return asJson(r, "malha bancada");
}
