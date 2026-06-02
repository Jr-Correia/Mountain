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
export async function getIngestStatus(): Promise<IngestStatus> {
  const r = await fetch(`${BASE}/ingest/status`);
  return r.json();
}
export async function getGraph(): Promise<Graph> {
  const r = await fetch(`${BASE}/graph`);
  return r.json();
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
