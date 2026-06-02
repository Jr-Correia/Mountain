import type { SearchResult, Contract, ProcedureStat, Signal, Graph, MunicipalityImpact, ForecastPoint, Coalition, EventRecord, EventStat } from "./types";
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
export async function getSignals(): Promise<Signal[]> {
  const r = await fetch(`${BASE}/signals`);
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
