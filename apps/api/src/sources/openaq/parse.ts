/**
 * Parser PURO do conector OpenAQ — Qualidade do Ar (Air Quality) para Portugal.
 *
 * ──────────────────────────────────────────────────────────────────────────────
 * FONTE (recon ao vivo 06-Jun-2026)
 *
 * OpenAQ API v3 (https://api.openaq.org/v3/...). A v3 EXIGE chave de API,
 * enviada no header `X-API-Key`. Sem chave, qualquer endpoint /v3 devolve:
 *   HTTP 401 {"message":"Unauthorized. A valid API key must be provided in the
 *   X-API-Key header."}
 * (confirmado ao vivo: GET /v3/locations?iso=PT → 401). O OpenAPI spec é público
 * (https://api.openaq.org/openapi.json → HTTP 200) e foi a fonte de verdade para
 * a forma EXATA das respostas usadas nas fixtures de teste.
 *
 * ENDPOINTS USADOS (estáveis, parametrizáveis; exigem X-API-Key):
 *   1. GET /v3/locations?iso=PT&limit=1000
 *        → estações (Location) de Portugal. Cada Location traz:
 *          id, name, locality (≈ concelho/cidade), timezone, country{code,name},
 *          coordinates{latitude,longitude}, e `sensors[]` — cada sensor liga
 *          UM parâmetro (pm25/pm10/no2/o3/…) a UM `sensors_id`.
 *   2. GET /v3/sensors/{sensors_id}/days?datetime_from=...&datetime_to=...&limit=...
 *        → série DIÁRIA agregada (DailyData[]) desse sensor:
 *          value (média diária), parameter{name,units,displayName},
 *          period{datetimeFrom{utc,local},datetimeTo}, summary{avg,min,max,…},
 *          coverage{observedCount,percentCoverage,…}.
 *
 * ──────────────────────────────────────────────────────────────────────────────
 * MAPEAMENTO → backbone genérico indicators / indicator_values
 *   1 Indicator POR PARÂMETRO (pm25, pm10, no2, o3, …):
 *     - id          = "openaq:air-quality-{param}"   (ex. "openaq:air-quality-pm25")
 *     - source      = "OpenAQ"
 *     - theme       = "ambiente"
 *     - unit        = µg/m³ (da própria resposta)
 *     - geo_level   = "estação"
 *     - periodicity = "diária"
 *   Cada DailyData de cada sensor → 1 IndicatorValue:
 *     - region_code = id da estação (Location.id), como string  → chaveável
 *     - region      = nome da estação (Location.name)
 *     - period      = "YYYY-MM-DD" (data LOCAL do início do dia; datetimeFrom.local)
 *     - period_year = ano
 *     - category    = nome do parâmetro (pm25/pm10/no2/o3) — a "categoria"
 *     - value       = média diária (DailyData.value), µg/m³; null se sem dados
 *     - dims        = { station, locality, concelho, lat, lng, units, param_display,
 *                       coverage_pct, observed_count } — preservação máxima
 *
 *   JOIN a `muni_crosswalk`: a estação carrega `locality` (≈ concelho); o conector
 *   resolve por nome (locality ↔ muni_crosswalk.municipio). Ver docs/data-catalog.md.
 *
 * 100% puro — sem rede, sem BD, sem libs externas. Testável isoladamente.
 */

import type { Indicator, IndicatorValue } from "../../domain/indicator";
import { parseNum } from "../../utils/parse-num";

// ── tipos da resposta OpenAQ (subconjunto usado) ─────────────────────────────

export interface OpenAqDatetime {
  utc: string | null;
  local: string | null;
}

export interface OpenAqParameterBase {
  id?: number;
  name: string; // "pm25" | "pm10" | "no2" | "o3" | "co" | "so2" | …
  units?: string | null; // "µg/m³"
  displayName?: string | null; // "PM2.5"
}

export interface OpenAqSensorBase {
  id: number;
  name?: string | null;
  parameter: OpenAqParameterBase;
}

export interface OpenAqLocation {
  id: number;
  name?: string | null;
  locality?: string | null;
  timezone?: string | null;
  country?: { id?: number; code?: string | null; name?: string | null } | null;
  coordinates?: { latitude?: number | null; longitude?: number | null } | null;
  isMobile?: boolean;
  isMonitor?: boolean;
  sensors?: OpenAqSensorBase[] | null;
}

export interface OpenAqLocationsResponse {
  meta?: unknown;
  results?: OpenAqLocation[] | null;
}

export interface OpenAqDailyData {
  value: number | null;
  parameter: OpenAqParameterBase;
  period?: {
    label?: string;
    interval?: string;
    datetimeFrom?: OpenAqDatetime | null;
    datetimeTo?: OpenAqDatetime | null;
  } | null;
  summary?: { avg?: number | null; min?: number | null; max?: number | null } | null;
  coverage?: {
    observedCount?: number | null;
    percentCoverage?: number | null;
    percentComplete?: number | null;
  } | null;
}

export interface OpenAqDaysResponse {
  meta?: unknown;
  results?: OpenAqDailyData[] | null;
}

// ── estrutura intermédia: estações + sensores ────────────────────────────────

export interface ParsedStationSensor {
  /** id do sensor — usado em /v3/sensors/{id}/days */
  sensorId: number;
  /** nome do parâmetro normalizado (minúsculas): "pm25" | "pm10" | "no2" | "o3" */
  parameter: string;
  /** unidades reportadas pela fonte ("µg/m³"). */
  units: string | null;
  /** nome de apresentação ("PM2.5"). */
  displayName: string | null;
}

export interface ParsedStation {
  /** id da estação (Location.id), como string — usado como region_code. */
  stationId: string;
  /** nome da estação. */
  name: string;
  /** localidade ≈ concelho/cidade — usado no JOIN a muni_crosswalk. */
  locality: string | null;
  countryCode: string | null;
  lat: number | null;
  lng: number | null;
  /** sensores desta estação cujos parâmetros nos interessam. */
  sensors: ParsedStationSensor[];
}

/** Parâmetros de qualidade do ar que ingerimos (poluentes principais). */
export const AIR_PARAMS = ["pm25", "pm10", "no2", "o3", "so2", "co"] as const;
export type AirParam = (typeof AIR_PARAMS)[number];
const AIR_PARAM_SET = new Set<string>(AIR_PARAMS);

/** Nomes "bonitos" por parâmetro para o nome do indicador. */
const PARAM_LABEL: Record<string, string> = {
  pm25: "PM2.5",
  pm10: "PM10",
  no2: "NO₂",
  o3: "O₃",
  so2: "SO₂",
  co: "CO",
};

// ── parse de /v3/locations ───────────────────────────────────────────────────

/** Normaliza o nome de um parâmetro: minúsculas, sem espaços/símbolos. */
export function normalizeParam(name: string): string {
  return String(name ?? "").trim().toLowerCase().replace(/[\s.]/g, "");
}

/**
 * Parseia a resposta de /v3/locations → estações com os seus sensores.
 * Filtra para conservar apenas os sensores de poluentes em AIR_PARAMS.
 * Estações sem sensores relevantes são descartadas. PURO.
 */
export function parseLocations(json: OpenAqLocationsResponse): ParsedStation[] {
  const results = Array.isArray(json?.results) ? json!.results! : [];
  const stations: ParsedStation[] = [];

  for (const loc of results) {
    if (loc == null || loc.id == null) continue;
    const sensorList = Array.isArray(loc.sensors) ? loc.sensors : [];
    const sensors: ParsedStationSensor[] = [];

    for (const s of sensorList) {
      if (s == null || s.id == null || s.parameter == null) continue;
      const param = normalizeParam(s.parameter.name);
      if (!AIR_PARAM_SET.has(param)) continue;
      sensors.push({
        sensorId: s.id,
        parameter: param,
        units: s.parameter.units ?? null,
        displayName: s.parameter.displayName ?? null,
      });
    }

    if (sensors.length === 0) continue;

    stations.push({
      stationId: String(loc.id),
      name: (loc.name ?? "").trim() || String(loc.id),
      locality: loc.locality != null ? String(loc.locality).trim() || null : null,
      countryCode: loc.country?.code ?? null,
      lat: loc.coordinates?.latitude ?? null,
      lng: loc.coordinates?.longitude ?? null,
      sensors,
    });
  }

  return stations;
}

// ── indicador por parâmetro ──────────────────────────────────────────────────

export function indicatorIdForParam(param: string): string {
  return `openaq:air-quality-${normalizeParam(param)}`;
}

/** Constrói o Indicator (metadados) para um parâmetro. */
export function buildIndicator(param: string, units: string | null): Indicator {
  const p = normalizeParam(param);
  const label = PARAM_LABEL[p] ?? p.toUpperCase();
  return {
    id: indicatorIdForParam(p),
    source: "OpenAQ",
    code: `air-quality-${p}`,
    name: `Qualidade do ar — ${label} (média diária por estação)`,
    theme: "ambiente",
    unit: units ?? "µg/m³",
    geoLevel: "estação",
    periodicity: "diária",
    sourceUrl: "https://api.openaq.org/v3/sensors/{id}/days",
    lastPeriod: null,
  };
}

// ── parse de /v3/sensors/{id}/days ───────────────────────────────────────────

/** Extrai a data civil "YYYY-MM-DD" de um DatetimeObject (prefere local, cai p/ utc). */
export function dayOf(dt: OpenAqDatetime | null | undefined): string | null {
  const raw = dt?.local ?? dt?.utc ?? null;
  if (!raw) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(raw));
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

/** Contexto da estação/sensor para mapear as observações diárias. */
export interface SensorContext {
  station: ParsedStation;
  sensor: ParsedStationSensor;
  /** concelho resolvido (via crosswalk) — opcional; cai para locality. */
  concelho?: string | null;
}

export interface MappedDays {
  indicator: Indicator;
  values: IndicatorValue[];
  /** período mais recente observado ("YYYY-MM-DD"), null se nenhum. */
  lastPeriod: string | null;
}

/**
 * Mapeia a resposta diária de UM sensor → IndicatorValue[] (1 por dia).
 * region_code = id da estação; category = parâmetro; value = média diária.
 * PURO — recebe o JSON já parseado e o contexto da estação/sensor.
 */
export function mapSensorDays(
  json: OpenAqDaysResponse,
  ctx: SensorContext,
): MappedDays {
  const results = Array.isArray(json?.results) ? json!.results! : [];
  const { station, sensor } = ctx;
  const param = sensor.parameter;
  const concelho = ctx.concelho ?? station.locality ?? null;

  const indicator = buildIndicator(param, sensor.units);
  const values: IndicatorValue[] = [];
  let lastPeriod: string | null = null;

  for (const d of results) {
    if (d == null) continue;
    const period = dayOf(d.period?.datetimeFrom);
    if (!period) continue;
    // value pode vir null (dia sem dados); summary.avg como fallback.
    const value = d.value != null ? parseNum(d.value) : parseNum(d.summary?.avg);
    if (lastPeriod === null || period > lastPeriod) lastPeriod = period;

    const dims: Record<string, string> = {
      station: station.name,
      station_id: station.stationId,
      param,
    };
    if (concelho) dims.concelho = concelho;
    if (station.locality) dims.locality = station.locality;
    if (sensor.units) dims.units = sensor.units;
    if (sensor.displayName) dims.param_display = sensor.displayName;
    if (station.lat != null) dims.lat = String(station.lat);
    if (station.lng != null) dims.lng = String(station.lng);
    if (d.coverage?.percentCoverage != null) dims.coverage_pct = String(d.coverage.percentCoverage);
    if (d.coverage?.observedCount != null) dims.observed_count = String(d.coverage.observedCount);

    values.push({
      indicatorId: indicator.id,
      regionCode: station.stationId,
      region: station.name,
      period,
      periodYear: Number(period.slice(0, 4)),
      category: param,
      value,
      dims,
    });
  }

  return { indicator: { ...indicator, lastPeriod }, values, lastPeriod };
}

export { PARAM_LABEL };
