/**
 * P4 — Rotas de catástrofes/risco.
 * Normaliza o output das análises (snake_case do SQL) para o contrato do
 * frontend: camelCase e arrays diretos. Montar com: app.route("/hazards", hazards)
 */

import { Hono } from "hono";
import {
  byRegion,
  ranking,
  seasonality,
  trend,
  historicCatalog,
  emergencyContracts,
  type ByRegionParams,
} from "../analysis/hazards";
import { cached, ANALYSIS_TTL } from "../cache";

export const hazards = new Hono();

// snake_case (SQL) → camelCase (API).
const regionRow = (r: any) => ({
  region: r.region,
  district: r.district ?? null,
  municipality: r.municipality ?? null,
  count: r.count,
  metricSum: r.total_metric ?? 0,
});
const trendRow = (r: any) => ({ year: r.year, count: r.count, metricSum: r.total_metric ?? 0 });
const seasonRow = (r: any) => ({ month: r.month, count: r.count, metricSum: r.total_metric ?? 0 });
const historicRow = (r: any) => ({
  id: r.id,
  type: r.type,
  title: r.title,
  description: r.description ?? null,
  severity: r.severity ?? null,
  lat: r.lat ?? null,
  lng: r.lng ?? null,
  region: r.region ?? null,
  district: r.district ?? null,
  municipality: r.municipality ?? null,
  occurredAt: r.occurred_at ?? null,
  url: r.url ?? null,
  metricValue: r.metric_value ?? null,
  metricUnit: r.metric_unit ?? null,
});

// GET /hazards/by-region?type=&from=&to=&level=  — mapa de calor por nível geográfico.
hazards.get("/by-region", async (c) => {
  const type = c.req.query("type") || undefined;
  const from = c.req.query("from") || undefined;
  const to = c.req.query("to") || undefined;
  const rawLevel = c.req.query("level");
  const level =
    rawLevel === "district" || rawLevel === "municipality"
      ? (rawLevel as ByRegionParams["level"])
      : "region";
  const key = `hazards:by-region:${type ?? ""}:${from ?? ""}:${to ?? ""}:${level}`;
  const data = await cached(key, ANALYSIS_TTL, () => byRegion({ type, from, to, level }));
  return c.json(data.map(regionRow));
});

// GET /hazards/ranking?type=&metric=&limit=  — "onde há mais" por contagem ou métrica.
hazards.get("/ranking", async (c) => {
  const type = c.req.query("type") ?? "incêndio";
  const metric = c.req.query("metric") === "metric_value" ? ("metric_value" as const) : ("count" as const);
  const limit = Math.min(parseInt(c.req.query("limit") ?? "10", 10) || 10, 100);
  const key = `hazards:ranking:${type}:${metric}:${limit}`;
  const data = await cached(key, ANALYSIS_TTL, () => ranking({ type, metric, limit }));
  return c.json(data.map(regionRow));
});

// GET /hazards/seasonality?type=  — distribuição por mês (1-12).
hazards.get("/seasonality", async (c) => {
  const type = c.req.query("type") || undefined;
  const key = `hazards:seasonality:${type ?? ""}`;
  const data = await cached(key, ANALYSIS_TTL, () => seasonality({ type }));
  return c.json(data.map(seasonRow));
});

// GET /hazards/trend?type=&from=&to=  — série anual (contagem + métrica).
hazards.get("/trend", async (c) => {
  const type = c.req.query("type") || undefined;
  const from = c.req.query("from") || undefined;
  const to = c.req.query("to") || undefined;
  const key = `hazards:trend:${type ?? ""}:${from ?? ""}:${to ?? ""}`;
  const data = await cached(key, ANALYSIS_TTL, () => trend({ type, from, to }));
  return c.json(data.map(trendRow));
});

// GET /hazards/historic  — catálogo histórico (1755…), cronológico.
hazards.get("/historic", async (c) => {
  const data = await cached("hazards:historic", ANALYSIS_TTL, historicCatalog);
  return c.json(data.map(historicRow));
});

// GET /hazards/emergency-contracts?from=&to=&q=  — cruzamento catástrofe × gasto público.
hazards.get("/emergency-contracts", async (c) => {
  const from = c.req.query("from") || undefined;
  const to = c.req.query("to") || undefined;
  const q = c.req.query("q") || undefined;
  const key = `hazards:emergency-contracts:${from ?? ""}:${to ?? ""}:${q ?? ""}`;
  const result = await cached(key, ANALYSIS_TTL, () => emergencyContracts({ from, to, q }));
  return c.json({ contracts: result.contracts, totalEur: result.total_eur, count: result.count });
});
