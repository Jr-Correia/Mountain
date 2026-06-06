/**
 * Conector OpenAQ — Qualidade do Ar (Air Quality) para Portugal.
 *
 * ──────────────────────────────────────────────────────────────────────────────
 * RECON AO VIVO (06-Jun-2026)
 *
 * OpenAQ API v3 (https://api.openaq.org/v3/...) EXIGE uma chave de API enviada no
 * header `X-API-Key`. Confirmado ao vivo:
 *   GET /v3/locations?iso=PT&limit=1 → HTTP 401
 *   {"message":"Unauthorized. A valid API key must be provided in the X-API-Key header."}
 * O OpenAPI spec (https://api.openaq.org/openapi.json) é público (HTTP 200) e
 * forneceu a forma EXATA das respostas (fixtures de teste fiéis ao contrato).
 *
 * Este conector lê a chave de OPENAQ_KEY (ou OPENAQ_API_KEY). SEM chave definida,
 * a ingestão pára cedo e devolve um resultado vazio com aviso — NÃO rebenta. Com
 * chave, funciona end-to-end.
 *
 * FLUXO:
 *   1. GET /v3/locations?iso=PT&limit=1000 → estações PT + os seus sensores.
 *      archiveRaw do JSON; parseLocations (parser puro) filtra poluentes.
 *   2. Para cada estação, resolve o concelho via muni_crosswalk (locality ↔ municipio).
 *   3. Para cada sensor (pm25/pm10/no2/o3/…), GET /v3/sensors/{id}/days
 *      (janela DAYS_BACK dias). archiveRaw; mapSensorDays → IndicatorValue[].
 *   4. Acumula 1 Indicator por parâmetro + todas as observações; upsert idempotente.
 *   Tolerante: estação/sensor que falhe não derruba os restantes.
 * ──────────────────────────────────────────────────────────────────────────────
 */

import { upsertIndicator, upsertIndicatorValues } from "../../repo/indicators";
import { archiveRaw } from "../../repo/source-files";
import { byMunicipio } from "../../repo/muni-crosswalk";
import {
  parseLocations,
  mapSensorDays,
  type ParsedStation,
  type OpenAqLocationsResponse,
  type OpenAqDaysResponse,
} from "./parse";
import type { Indicator, IndicatorValue } from "../../domain/indicator";

const BASE = "https://api.openaq.org/v3";
const SOURCE_NAME = "OpenAQ";
const ISO = "PT";

/** Quantos dias para trás pedir na série diária por sensor. */
const DAYS_BACK = Number(process.env.OPENAQ_DAYS_BACK ?? 365);
/** Máx. de estações a processar por run (limita custo/rate-limit). 0 = sem limite. */
const MAX_STATIONS = Number(process.env.OPENAQ_MAX_STATIONS ?? 0);

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Lê a chave de API do ambiente (OPENAQ_KEY tem prioridade). */
export function openAqKey(): string | null {
  return (process.env.OPENAQ_KEY ?? process.env.OPENAQ_API_KEY ?? "").trim() || null;
}

/** Formata uma data UTC (YYYY-MM-DD) há N dias atrás. */
function isoDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/**
 * Fetch JSON de um endpoint OpenAQ v3 com header X-API-Key, retry em 429/503/timeout.
 * Devolve { json, bytes } para arquivo. Lança em 401 (chave inválida/ausente).
 */
async function fetchJson(
  path: string,
  apiKey: string,
  attempt = 1,
): Promise<{ json: any; bytes: Buffer }> {
  const url = `${BASE}${path}`;
  try {
    const res = await fetch(url, {
      headers: {
        "X-API-Key": apiKey,
        "User-Agent": "Mozilla/5.0 Mountain/1.0 (+OSINT civic-tech)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(30_000),
    });
    if ((res.status === 429 || res.status === 503) && attempt < 4) {
      await delay(2000 * attempt);
      return fetchJson(path, apiKey, attempt + 1);
    }
    if (res.status === 401) {
      throw new Error(`OpenAQ 401 — chave de API inválida ou em falta (X-API-Key). ${url}`);
    }
    if (!res.ok) throw new Error(`OpenAQ HTTP ${res.status} — ${url}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    const json = JSON.parse(bytes.toString("utf8"));
    return { json, bytes };
  } catch (err) {
    if (attempt < 4 && (err as any)?.name === "TimeoutError") {
      await delay(2000 * attempt);
      return fetchJson(path, apiKey, attempt + 1);
    }
    throw err;
  }
}

/** Resolve o concelho de uma estação via crosswalk (locality ↔ municipio). */
async function resolveConcelho(station: ParsedStation): Promise<string | null> {
  if (!station.locality) return null;
  try {
    const hit = await byMunicipio(station.locality);
    return hit?.municipio ?? station.locality;
  } catch {
    return station.locality;
  }
}

export interface OpenAqResult {
  ok: boolean;
  reason?: string;
  indicators: number;
  values: number;
  stations: number;
}

/**
 * Ingestão de qualidade do ar (OpenAQ v3) para Portugal.
 * Lê OPENAQ_KEY; sem chave devolve { ok:false } com aviso (não rebenta).
 */
export async function ingestOpenAq(): Promise<OpenAqResult> {
  const apiKey = openAqKey();
  if (!apiKey) {
    console.warn(
      "[OpenAQ] OPENAQ_KEY/OPENAQ_API_KEY não definida — ingestão ignorada (a v3 exige X-API-Key).",
    );
    return { ok: false, reason: "missing_api_key", indicators: 0, values: 0, stations: 0 };
  }

  // 1) Estações PT + sensores.
  const locPath = `/locations?iso=${ISO}&limit=1000`;
  const { json: locJson, bytes: locBytes } = await fetchJson(locPath, apiKey);
  try {
    await archiveRaw(
      { source: SOURCE_NAME, kind: "json", fileName: `openaq-locations-${ISO}.json`, url: `${BASE}${locPath}` },
      locBytes,
    );
  } catch (e) {
    console.warn("[OpenAQ] archiveRaw locations falhou:", (e as any)?.message ?? e);
  }

  let stations = parseLocations(locJson as OpenAqLocationsResponse);
  if (MAX_STATIONS > 0) stations = stations.slice(0, MAX_STATIONS);
  console.log(`[OpenAQ] ${stations.length} estações PT com sensores de poluentes`);

  const from = isoDaysAgo(DAYS_BACK);
  const to = isoDaysAgo(0);

  // Acumuladores: 1 Indicator por parâmetro; valores por chave composta.
  const indicators = new Map<string, Indicator>();
  const byKey = new Map<string, IndicatorValue>();

  for (const station of stations) {
    const concelho = await resolveConcelho(station);

    for (const sensor of station.sensors) {
      const daysPath =
        `/sensors/${sensor.sensorId}/days` +
        `?datetime_from=${from}&datetime_to=${to}&limit=1000`;
      try {
        const { json: dayJson, bytes: dayBytes } = await fetchJson(daysPath, apiKey);
        try {
          await archiveRaw(
            {
              source: SOURCE_NAME,
              kind: "json",
              fileName: `openaq-sensor-${sensor.sensorId}-days.json`,
              url: `${BASE}${daysPath}`,
            },
            dayBytes,
          );
        } catch (e) {
          console.warn(`[OpenAQ] archiveRaw sensor ${sensor.sensorId} falhou:`, (e as any)?.message ?? e);
        }

        const { indicator, values } = mapSensorDays(dayJson as OpenAqDaysResponse, {
          station,
          sensor,
          concelho,
        });
        if (values.length === 0) continue;

        // Guarda/actualiza o indicador (mantém o lastPeriod mais recente).
        const prev = indicators.get(indicator.id);
        if (!prev || (indicator.lastPeriod ?? "") > (prev.lastPeriod ?? "")) {
          indicators.set(indicator.id, indicator);
        }
        for (const v of values) {
          byKey.set(`${v.indicatorId}|${v.regionCode}|${v.period}|${v.category}`, v);
        }
      } catch (err) {
        console.error(
          `[OpenAQ] estação ${station.name} sensor ${sensor.sensorId} (${sensor.parameter}): erro —`,
          (err as any)?.message ?? err,
        );
      }
      await delay(200); // gentileza com o rate-limit
    }
  }

  // Upsert: primeiro os indicadores, depois as observações.
  for (const ind of indicators.values()) await upsertIndicator(ind);
  const merged = [...byKey.values()];
  const n = merged.length ? await upsertIndicatorValues(merged) : 0;

  console.log(
    `[OpenAQ] concluído — ${indicators.size} indicador(es), ${n} observações (estação × dia × parâmetro)`,
  );
  return { ok: true, indicators: indicators.size, values: n, stations: stations.length };
}
