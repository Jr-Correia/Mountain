import type { SearchResult, Contract, ProcedureStat, Signal, Graph, MunicipalityImpact, ForecastPoint, Coalition, EventRecord, EventStat, EntityResult, Entity, EntityContracts, Strategy, IngestStatus, Indicator, IndicatorSeries, IndicatorTheme, MunicipioCross, Lead, LeadSummary, CountrySerie, RelateResult, LensSummary, LensKpiResult, DiscoveryRow, WorkbenchFieldRef, WorkbenchComposeResult, WorkbenchMunicipio, WorkbenchMeshResult, WorkbenchSliceInfo, Ontology, FoundryObjectList, FoundryObjectDetail, QueueListResponse, QueueItem, QueueSummary, QueueGeoBucket, InvestigationBoard, InvestigationBoardDetail, BoardItem, BoardDecision } from "./types";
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

/** Cache de sessão para GETs de catálogo (temas/campos): voltar atrás ou trocar
 *  de tema não refaz o pedido. Dedupe de pedidos em curso incluído. */
const memoCache = new Map<string, { exp: number; v: unknown }>();
const inflight = new Map<string, Promise<unknown>>();
const MEMO_TTL_MS = 5 * 60_000;

async function cachedGet<T>(url: string, what: string): Promise<T> {
  const hit = memoCache.get(url);
  if (hit && hit.exp > Date.now()) return hit.v as T;
  const pending = inflight.get(url);
  if (pending) return pending as Promise<T>;
  const p = (async () => {
    try {
      const v = await asJson<T>(await fetch(url), what);
      memoCache.set(url, { v, exp: Date.now() + MEMO_TTL_MS });
      return v;
    } finally {
      inflight.delete(url);
    }
  })();
  inflight.set(url, p);
  return p;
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
  return cachedGet<ProcedureStat[]>(`${BASE}/contracts/stats?${qs}`, "estatísticas").catch(() => []);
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
export async function getEntityContracts(
  id: string,
  params: { limit?: number; offset?: number; year?: number } = {},
): Promise<EntityContracts> {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]),
  ).toString();
  const r = await fetch(`${BASE}/entities/${encodeURIComponent(id)}/contracts${qs ? `?${qs}` : ""}`);
  return r.json();
}
export async function getEntitySignals(id: string): Promise<Signal[]> {
  const r = await fetch(`${BASE}/entities/${encodeURIComponent(id)}/signals`);
  return r.json();
}
export async function getSignals(params: {
  severity?: string; type?: string; limit?: number; offset?: number;
} = {}): Promise<Signal[]> {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)]),
  ).toString();
  const r = await fetch(`${BASE}/signals${qs ? `?${qs}` : ""}`);
  return r.json();
}
export async function getSignalCount(params: { severity?: string; type?: string } = {}): Promise<number> {
  const entries = Object.entries(params).filter(([, v]) => v != null && v !== "");
  entries.push(["count", "1"]);
  const qs = new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString();
  const r = await fetch(`${BASE}/signals?${qs}`);
  const d = await r.json() as { count: number };
  return d.count ?? 0;
}
export async function getStrategies(): Promise<Strategy[]> {
  return cachedGet<Strategy[]>(`${BASE}/signals/strategies`, "estratégias");
}
export interface LeadsResult { items: Lead[]; total: number; limit: number; offset: number; }
export async function getLeads(params: {
  kind?: string; severity?: string; verdict?: string; limit?: number; offset?: number;
} = {}): Promise<LeadsResult> {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)]),
  ).toString();
  return asJson<LeadsResult>(await fetch(`${BASE}/leads${qs ? `?${qs}` : ""}`), "leads");
}
export async function getLeadsSummary(): Promise<LeadSummary[]> {
  return asJson<LeadSummary[]>(await fetch(`${BASE}/leads/summary`), "leads/summary");
}
export async function getEntityLeads(id: string): Promise<Lead[]> {
  return asJson<Lead[]>(await fetch(`${BASE}/leads/entity/${encodeURIComponent(id)}`), "leads/entity");
}
export async function getSignalSummary(): Promise<{ type: string; count: number; totalValue: number }[]> {
  return cachedGet<{ type: string; count: number; totalValue: number }[]>(`${BASE}/signals/summary`, "resumo de sinais").catch(() => []);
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
  return cachedGet<Graph>(`${BASE}/graph`, "grafo");
}
export interface ExploreNode { id: string; label: string; type: "empresa" | "entidade"; sector: string; value: number; count: number; flagged: boolean; x?: number; y?: number; }
export interface ExploreLink { source: string; target: string; value: number; }
export interface ExploreGraph { nodes: ExploreNode[]; links: ExploreLink[]; sectors: string[]; }
/** Grafo denso para exploração (rede): nós já posicionados pelo servidor (FA2). */
const exploreMemo = new Map<string, Promise<ExploreGraph>>();
export async function getExploreGraph(opts: { limit?: number } = {}): Promise<ExploreGraph> {
  // no-store: a resposta é servida da cache do servidor (instantânea) e evita que o
  // browser sirva um payload antigo (ex.: sem x,y) quando a forma dos dados muda.
  // Memo de sessão à parte (payload ~0,5MB): re-entrar na página Rede é instantâneo.
  const qs = opts.limit ? `?limit=${opts.limit}` : "";
  const url = `${BASE}/graph/explore${qs}`;
  const hit = exploreMemo.get(url);
  if (hit) return hit;
  const p = fetch(url, { cache: "no-store" }).then((r) => r.json() as Promise<ExploreGraph>);
  exploreMemo.set(url, p);
  p.catch(() => exploreMemo.delete(url));
  return p;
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
  return cachedGet<MunicipalityImpact[]>(`${BASE}/society`, "sociedade");
}
export async function getForecast(): Promise<ForecastPoint[]> {
  return cachedGet<ForecastPoint[]>(`${BASE}/society/forecast`, "previsão");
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
  totals: {
    contracts: number; withoutDate: number; entities: number; withNif: number;
    authorities: number; contractors: number;
    indicators: number; indicatorValueRows: number; indicatorsMultiYear: number;
  };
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
  return cachedGet<{ byDistrict: DistrictCoverage[] }>(`${BASE}/coverage/map`, "mapa de cobertura");
}
export async function getCoalitions(params: { limit?: number } = {}): Promise<Coalition[]> {
  const qs = params.limit ? `?limit=${params.limit}` : "";
  return cachedGet<Coalition[]>(`${BASE}/coalitions${qs}`, "coligações");
}
export async function getEvents(params: Record<string, string> = {}): Promise<EventRecord[]> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "")).toString();
  return cachedGet<EventRecord[]>(`${BASE}/events?${qs}`, "eventos");
}
export async function getEventStats(): Promise<EventStat[]> {
  return cachedGet<EventStat[]>(`${BASE}/events/stats`, "estatísticas de eventos");
}
export interface RiskRegion { region: string; score: number; count: number; recentCount: number; lastYear: number | null; }
/** Índice de risco por região (0-100) para um tipo de evento (sismo, incêndio…). EXPERIMENTAL. */
export async function getRiskRegions(type: string): Promise<RiskRegion[]> {
  return cachedGet<RiskRegion[]>(`${BASE}/risk/regions?type=${encodeURIComponent(type)}`, "risco").catch(() => []);
}

// ── Indicadores estatísticos (INE / Eurostat / BPstat) + cruzamento municipal ──
export async function getIndicatorThemes(): Promise<IndicatorTheme[]> {
  return cachedGet<IndicatorTheme[]>(`${BASE}/indicators/themes`, "temas de indicadores").catch(() => []);
}
export async function getIndicators(params: {
  theme?: string; source?: string; q?: string; limit?: number; offset?: number;
} = {}): Promise<Indicator[]> {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)]),
  ).toString();
  return cachedGet<Indicator[]>(`${BASE}/indicators${qs ? `?${qs}` : ""}`, "indicadores").catch(() => []);
}
/** Série de um indicador. O id contém ":" (ex. "ine:0008074") — caminho válido sem encode. */
export async function getIndicatorSeries(
  id: string,
  params: { region?: string; from?: string; to?: string } = {},
): Promise<IndicatorSeries | null> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  return cachedGet<IndicatorSeries>(`${BASE}/indicators/${id}${qs ? `?${qs}` : ""}`, "série").catch(() => null);
}
export async function getMunicipalCross(params: { limit?: number; flagged?: boolean } = {}): Promise<MunicipioCross[]> {
  const entries: [string, string][] = [];
  if (params.limit) entries.push(["limit", String(params.limit)]);
  if (params.flagged) entries.push(["flagged", "1"]);
  const qs = new URLSearchParams(entries).toString();
  return cachedGet<MunicipioCross[]>(`${BASE}/municipios/cross${qs ? `?${qs}` : ""}`, "cruzamento municipal").catch(() => []);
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

export interface CoaStepResult {
  label: string;
  capabilityId: string;
  summary: unknown;
  sources: AskSource[];
}

export interface CoaResult extends AskResult {
  itemId: string;
  capabilityId: "coa";
  steps: CoaStepResult[];
  suggestedLinks: { label: string; href: string }[];
}

export interface CoaJobResponse {
  jobId: string;
  status: "pending" | "running" | "done" | "failed";
  result?: CoaResult | null;
  error?: string | null;
}

export async function startCoaJob(itemId: string): Promise<{ jobId: string; status: string }> {
  const r = await fetch(`${BASE}/queue/${encodeURIComponent(itemId)}/coa`, { method: "POST" });
  return asJson(r, "Gerar roteiro COA");
}

export async function getCoaJob(itemId: string, jobId: string): Promise<CoaJobResponse> {
  const r = await fetch(`${BASE}/queue/${encodeURIComponent(itemId)}/coa/${jobId}`);
  return asJson(r, "Estado do roteiro COA");
}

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
  return cachedGet<CatalogTheme[]>(`${BASE}/catalog/themes`, "temas do catálogo").catch(() => []);
}
export async function getCatalogTheme(
  theme: string,
  params: { q?: string; limit?: number; offset?: number } = {},
): Promise<CatalogIndicator[]> {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)]),
  ).toString();
  return cachedGet<CatalogIndicator[]>(`${BASE}/catalog/theme/${encodeURIComponent(theme)}${qs ? `?${qs}` : ""}`, "catálogo").catch(() => []);
}
export async function getIndicatorDims(varcd: string): Promise<IndicatorDims | null> {
  return cachedGet<IndicatorDims>(`${BASE}/catalog/dims/${varcd}`, "dimensões").catch(() => null);
}
export async function getDatasetCatalog(): Promise<{ groups: string[]; datasets: DatasetInfo[] }> {
  return cachedGet<{ groups: string[]; datasets: DatasetInfo[] }>(`${BASE}/catalog/datasets`, "datasets")
    .catch(() => ({ groups: [], datasets: [] }));
}

export async function getRelateSeries(params: { q?: string; limit?: number } = {}): Promise<CountrySerie[]> {
  const qs = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)]),
  ).toString();
  return cachedGet<CountrySerie[]>(`${BASE}/relate/series${qs ? `?${qs}` : ""}`, "séries");
}
export async function getRelate(x: string, y: string): Promise<RelateResult> {
  const qs = `x=${encodeURIComponent(x)}&y=${encodeURIComponent(y)}`;
  return cachedGet<RelateResult>(`${BASE}/relate?${qs}`, "relação");
}

export async function getLenses(): Promise<LensSummary[]> {
  return cachedGet<LensSummary[]>(`${BASE}/lenses`, "lentes");
}
export async function getLensKpis(id: string): Promise<LensKpiResult> {
  return cachedGet<LensKpiResult>(`${BASE}/lenses/${encodeURIComponent(id)}`, "KPIs da lente");
}

export async function getDiscoveries(): Promise<DiscoveryRow[]> {
  return cachedGet<DiscoveryRow[]>(`${BASE}/discoveries`, "descobertas");
}

export async function getWorkbenchThemes(params: { geo?: "pais" | "muni"; geocod?: string } = {}): Promise<{ theme: string; count: number }[]> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  return cachedGet(`${BASE}/workbench/themes${qs ? `?${qs}` : ""}`, "temas bancada");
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
  return cachedGet(`${BASE}/workbench/fields${qs ? `?${qs}` : ""}`, "campos bancada");
}

export async function getWorkbenchSlices(
  id: string,
  opts: { geo?: "pais" | "muni"; geocod?: string } = {},
): Promise<WorkbenchSliceInfo> {
  const qs = new URLSearchParams({ id, ...Object.fromEntries(Object.entries(opts).filter(([, v]) => v)) }).toString();
  return cachedGet(`${BASE}/workbench/slices?${qs}`, "recortes bancada");
}

export async function getWorkbenchMunicipios(q: string): Promise<WorkbenchMunicipio[]> {
  const qs = new URLSearchParams({ q }).toString();
  return cachedGet(`${BASE}/workbench/municipios?${qs}`, "municípios");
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

// ── Mountain Foundry (SP1): ontologia + objetos ─────────────────────────────
export async function getOntologyInfo(): Promise<Ontology> {
  return asJson(await fetch(`${BASE}/ontology`), "ontologia");
}
export async function getFoundryObjects(type: string, params: Record<string, string> = {}): Promise<FoundryObjectList> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "")).toString();
  return asJson(await fetch(`${BASE}/objects/${encodeURIComponent(type)}${qs ? `?${qs}` : ""}`), "objetos");
}
export async function getFoundryObject(type: string, id: string): Promise<FoundryObjectDetail> {
  return asJson(await fetch(`${BASE}/objects/${encodeURIComponent(type)}/${encodeURIComponent(id)}`), "objeto");
}
export async function getFoundryLinked(
  type: string, id: string, linkId: string, params: Record<string, string> = {},
): Promise<FoundryObjectList> {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "")).toString();
  return asJson(
    await fetch(`${BASE}/objects/${encodeURIComponent(type)}/${encodeURIComponent(id)}/links/${encodeURIComponent(linkId)}${qs ? `?${qs}` : ""}`),
    "objetos ligados",
  );
}

// ── Maven queue (/queue) ────────────────────────────────────────────────────
export async function getQueue(params?: Record<string, string>): Promise<QueueListResponse> {
  const qs = params
    ? new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "")).toString()
    : "";
  return asJson(await fetch(`${BASE}/queue${qs ? `?${qs}` : ""}`), "fila");
}
export async function getQueueItem(id: string): Promise<QueueItem> {
  return asJson(await fetch(`${BASE}/queue/${encodeURIComponent(id)}`), "item da fila");
}
export async function getQueueSummary(): Promise<QueueSummary> {
  return asJson(await fetch(`${BASE}/queue/summary`), "resumo da fila");
}
export async function getQueueGeo(): Promise<QueueGeoBucket[]> {
  return asJson(await fetch(`${BASE}/queue/geo`), "geo da fila");
}

// ── Power (/power) ────────────────────────────────────────────────────────────
export interface PowerAtGovernment {
  number: number;
  name: string;
  pm: string;
  parties: string[];
  startDate: string;
  endDate: string | null;
}

export interface PowerAtResponse {
  date: string;
  government: PowerAtGovernment | null;
  president: { holder: string; party: string } | null;
  ministers: { office: string; holder: string; party: string }[];
}

export async function getPowerAt(date: string): Promise<PowerAtResponse> {
  return asJson(
    await fetch(`${BASE}/power/at?date=${encodeURIComponent(date)}`),
    "contexto político",
  );
}

// ── Maven boards (/boards) — pastas de investigação (M4) ───────────────────
export async function listBoards(): Promise<InvestigationBoard[]> {
  return asJson(await fetch(`${BASE}/boards`), "pastas");
}
export async function createBoard(title: string): Promise<InvestigationBoard> {
  return asJson(
    await fetch(`${BASE}/boards`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    }),
    "criar pasta",
  );
}
export async function getBoard(id: string): Promise<InvestigationBoardDetail> {
  return asJson(await fetch(`${BASE}/boards/${encodeURIComponent(id)}`), "pasta");
}
export async function addBoardItem(
  boardId: string,
  queueItemId: string,
  note?: string,
): Promise<BoardItem> {
  return asJson(
    await fetch(`${BASE}/boards/${encodeURIComponent(boardId)}/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queueItemId, note }),
    }),
    "guardar na pasta",
  );
}
export async function updateBoardItem(
  boardId: string,
  queueItemId: string,
  opts: { decision?: BoardDecision | null; note?: string },
): Promise<BoardItem> {
  return asJson(
    await fetch(`${BASE}/boards/${encodeURIComponent(boardId)}/items/${encodeURIComponent(queueItemId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(opts),
    }),
    "actualizar item da pasta",
  );
}
