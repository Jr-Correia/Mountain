import type { SearchResult, Contract, ProcedureStat, Signal, Graph, MunicipalityImpact, ForecastPoint, Coalition, EventRecord, EventStat, EntityResult, Entity, EntityContracts, Strategy, IngestStatus } from "./types";
const BASE = "/api";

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
export interface ExploreNode { id: string; label: string; type: "empresa" | "entidade"; sector: string; value: number; count: number; flagged: boolean; }
export interface ExploreLink { source: string; target: string; value: number; }
export interface ExploreGraph { nodes: ExploreNode[]; links: ExploreLink[]; sectors: string[]; }
/** Grafo denso para exploração (rede 3D): muitos nós, payload leve, setor por nó. */
export async function getExploreGraph(): Promise<ExploreGraph> {
  const r = await fetch(`${BASE}/graph/explore`);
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
