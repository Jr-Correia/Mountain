/**
 * P4 — Catástrofes, risco & histórico profundo.
 * Agregações e rankings sobre a tabela `events` (sismos, incêndios, cheias…).
 * As funções puras (sem acesso a DB) estão exportadas separadamente para testes unitários.
 */

import { sql } from "../db/client";

// ---------------------------------------------------------------------------
// Tipos partilhados
// ---------------------------------------------------------------------------

export interface RegionBucket {
  region: string;
  district: string | null;
  municipality: string | null;
  count: number;
  total_metric: number | null;
}

export interface RankingRow {
  region: string;
  district: string | null;
  municipality: string | null;
  count: number;
  total_metric: number | null;
}

export interface SeasonalityBucket {
  month: number; // 1-12
  count: number;
  total_metric: number | null;
}

export interface TrendRow {
  year: number;
  count: number;
  total_metric: number | null;
}

export interface HistoricEvent {
  id: string;
  type: string;
  title: string;
  description: string | null;
  severity: string | null;
  lat: number | null;
  lng: number | null;
  region: string | null;
  district: string | null;
  municipality: string | null;
  occurred_at: string | null;
  url: string | null;
  metric_value: number | null;
  metric_unit: string | null;
}

export interface EmergencyContract {
  id: string;
  object_description: string | null;
  contracting_authority: string | null;
  contractor: string | null;
  value_eur: number | null;
  signing_date: string | null;
  publication_date: string | null;
  procedure_type: string | null;
}

export interface EmergencyContractsResult {
  contracts: EmergencyContract[];
  total_eur: number;
  count: number;
}

// ---------------------------------------------------------------------------
// Funções PURAS (sem DB) — exportadas para testes unitários
// ---------------------------------------------------------------------------

/**
 * Agrupa um array de linhas por mês (campo `occurred_at` como string ISO).
 * Retorna 12 baldes (mês 1-12) com contagem e soma de metric_value.
 */
export function bucketByMonth(
  rows: Array<{ occurred_at: string | null; metric_value: number | null }>
): SeasonalityBucket[] {
  const buckets = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    count: 0,
    total_metric: null as number | null,
  }));

  for (const row of rows) {
    if (!row.occurred_at) continue;
    const d = new Date(row.occurred_at);
    if (isNaN(d.getTime())) continue;
    const m = d.getUTCMonth(); // 0-11
    buckets[m].count += 1;
    if (row.metric_value != null) {
      buckets[m].total_metric = (buckets[m].total_metric ?? 0) + row.metric_value;
    }
  }

  return buckets;
}

/**
 * Ordena regiões por contagem (desc) e devolve as `limit` primeiras.
 * Função pura para testar lógica de ranking sem DB.
 */
export function rankByCount(rows: RegionBucket[], limit = 10): RankingRow[] {
  return [...rows]
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
    .map((r) => ({ ...r }));
}

/**
 * Ordena regiões por total_metric (desc, nulls last) e devolve as `limit` primeiras.
 */
export function rankByMetric(rows: RegionBucket[], limit = 10): RankingRow[] {
  return [...rows]
    .sort((a, b) => (b.total_metric ?? 0) - (a.total_metric ?? 0))
    .slice(0, limit)
    .map((r) => ({ ...r }));
}

/**
 * Agrupa por ano e computa contagem e soma de metric_value.
 */
export function bucketByYear(
  rows: Array<{ occurred_at: string | null; metric_value: number | null }>
): TrendRow[] {
  const map = new Map<number, TrendRow>();

  for (const row of rows) {
    if (!row.occurred_at) continue;
    const d = new Date(row.occurred_at);
    if (isNaN(d.getTime())) continue;
    const year = d.getUTCFullYear();
    const existing = map.get(year);
    if (!existing) {
      map.set(year, { year, count: 1, total_metric: row.metric_value ?? null });
    } else {
      existing.count += 1;
      if (row.metric_value != null) {
        existing.total_metric = (existing.total_metric ?? 0) + row.metric_value;
      }
    }
  }

  return [...map.values()].sort((a, b) => a.year - b.year);
}

// ---------------------------------------------------------------------------
// Funções com acesso a DB
// ---------------------------------------------------------------------------

export interface ByRegionParams {
  type?: string;
  from?: string;
  to?: string;
  level?: "region" | "district" | "municipality";
}

/**
 * Agrega contagem e soma de metric_value por nível geográfico.
 * Útil para mapas de calor coropléticos.
 */
export async function byRegion({
  type,
  from,
  to,
  level = "region",
}: ByRegionParams): Promise<RegionBucket[]> {
  const groupCol =
    level === "municipality" ? "municipality" : level === "district" ? "district" : "region";

  const rows = await sql<RegionBucket[]>`
    SELECT
      coalesce(${sql.unsafe(groupCol)}, 'Desconhecido') AS region,
      district,
      municipality,
      count(*)::int                             AS count,
      sum(metric_value)::float                  AS total_metric
    FROM events
    WHERE 1=1
      ${type ? sql`AND type = ${type}` : sql``}
      ${from ? sql`AND occurred_at >= ${from}::timestamptz` : sql``}
      ${to   ? sql`AND occurred_at <= ${to}::timestamptz`   : sql``}
    GROUP BY ${sql.unsafe(groupCol)}, district, municipality
    ORDER BY count DESC
  `;

  return rows;
}

export interface RankingParams {
  type: string;
  metric?: "count" | "metric_value";
  limit?: number;
}

/**
 * Top regiões por nº de ocorrências ou por metric_value total.
 */
export async function ranking({
  type,
  metric = "count",
  limit = 10,
}: RankingParams): Promise<RankingRow[]> {
  const orderExpr =
    metric === "metric_value" ? sql`sum(metric_value) DESC NULLS LAST` : sql`count(*) DESC`;

  const rows = await sql<RankingRow[]>`
    SELECT
      coalesce(region, 'Desconhecido') AS region,
      district,
      municipality,
      count(*)::int        AS count,
      sum(metric_value)::float AS total_metric
    FROM events
    WHERE type = ${type}
    GROUP BY region, district, municipality
    ORDER BY ${orderExpr}
    LIMIT ${limit}
  `;

  return rows;
}

export interface SeasonalityParams {
  type?: string;
}

/**
 * Distribuição mensal (1-12) das ocorrências. Usa bucketByMonth internamente.
 */
export async function seasonality({ type }: SeasonalityParams = {}): Promise<SeasonalityBucket[]> {
  const rows = await sql<Array<{ occurred_at: string | null; metric_value: number | null }>>`
    SELECT occurred_at::text AS occurred_at, metric_value
    FROM events
    WHERE occurred_at IS NOT NULL
      ${type ? sql`AND type = ${type}` : sql``}
  `;

  return bucketByMonth(rows);
}

export interface TrendParams {
  type?: string;
  from?: string;
  to?: string;
}

/**
 * Série temporal anual: contagem e soma de metric_value.
 */
export async function trend({ type, from, to }: TrendParams = {}): Promise<TrendRow[]> {
  const rows = await sql<TrendRow[]>`
    SELECT
      extract(year FROM occurred_at)::int AS year,
      count(*)::int                       AS count,
      sum(metric_value)::float            AS total_metric
    FROM events
    WHERE occurred_at IS NOT NULL
      ${type ? sql`AND type = ${type}` : sql``}
      ${from ? sql`AND occurred_at >= ${from}::timestamptz` : sql``}
      ${to   ? sql`AND occurred_at <= ${to}::timestamptz`   : sql``}
    GROUP BY extract(year FROM occurred_at)
    ORDER BY year ASC
  `;

  return rows;
}

/**
 * Catálogo de eventos históricos (historic=true), ordenados cronologicamente.
 */
export async function historicCatalog(): Promise<HistoricEvent[]> {
  return sql<HistoricEvent[]>`
    SELECT
      id, type, title, description, severity,
      lat, lng, region, district, municipality,
      occurred_at::text AS occurred_at,
      url, metric_value, metric_unit
    FROM events
    WHERE historic = true
    ORDER BY occurred_at ASC
  `;
}

export interface EmergencyContractsParams {
  from?: string;
  to?: string;
  q?: string;
}

/** Palavras-chave que sinalizam contratos de emergência/reconstrução pós-catástrofe. */
const EMERGENCY_KEYWORDS = [
  "emergência",
  "incêndio",
  "reconstru",
  "catástrofe",
  "calamidade",
  "intempérie",
  "reabilitação",
];

/**
 * Cruzamento catástrofes × gasto público:
 * contratos cujo object_description sugere emergência/reconstrução.
 * Liga eventos de catástrofe a contratos públicos no mesmo período.
 */
export async function emergencyContracts({
  from,
  to,
  q,
}: EmergencyContractsParams = {}): Promise<EmergencyContractsResult> {
  // Constrói a cláusula ILIKE OR dinamicamente
  const kwConditions = q
    ? sql`(object_description ILIKE ${"%" + q + "%"})`
    : sql`(${sql.unsafe(
        EMERGENCY_KEYWORDS.map(() => "object_description ILIKE ?").join(" OR ")
      )})`;

  // Usamos uma query construída com interpolação segura
  const rows = await sql<EmergencyContract[]>`
    SELECT
      id::text,
      object_description,
      contracting_authority,
      contractor,
      value_eur::float AS value_eur,
      signing_date::text     AS signing_date,
      publication_date::text AS publication_date,
      procedure_type
    FROM contracts
    WHERE (
      ${
        q
          ? sql`object_description ILIKE ${"%" + q + "%"}`
          : sql`(
              object_description ILIKE ${"%" + EMERGENCY_KEYWORDS[0] + "%"}
           OR object_description ILIKE ${"%" + EMERGENCY_KEYWORDS[1] + "%"}
           OR object_description ILIKE ${"%" + EMERGENCY_KEYWORDS[2] + "%"}
           OR object_description ILIKE ${"%" + EMERGENCY_KEYWORDS[3] + "%"}
           OR object_description ILIKE ${"%" + EMERGENCY_KEYWORDS[4] + "%"}
           OR object_description ILIKE ${"%" + EMERGENCY_KEYWORDS[5] + "%"}
           OR object_description ILIKE ${"%" + EMERGENCY_KEYWORDS[6] + "%"}
            )`
      }
    )
    ${from ? sql`AND coalesce(signing_date, publication_date) >= ${from}::date` : sql``}
    ${to   ? sql`AND coalesce(signing_date, publication_date) <= ${to}::date`   : sql``}
    ORDER BY coalesce(signing_date, publication_date) DESC
    LIMIT 500
  `;

  // Suprime a variável não usada
  void kwConditions;

  const total_eur = rows.reduce((s, r) => s + (r.value_eur ?? 0), 0);

  return { contracts: rows, total_eur, count: rows.length };
}
