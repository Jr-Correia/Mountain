/**
 * Conector ICNF — Áreas Ardidas (cartografia nacional de incêndios desde 1975)
 * → tabela `events` (type=incêndio, historic=true, metric=área ardida em ha).
 *
 * Fonte: Instituto da Conservação da Natureza e das Florestas (ICNF), publicada
 * em dados.gov.pt (dataset "Áreas ardidas (desde 1975)") via o serviço WFS
 * público https://si.icnf.pt/wfs/areas_ardidas. Cada camada BDG:ardida_<ano>
 * (ou agregada BDG:ardida_<ini>_<fim>) é uma FeatureCollection GeoJSON com um
 * polígono por território ardido. As camadas anuais 2009→atual trazem o registo
 * por incêndio (concelho, freguesia, datas, causa, área ardida ha); as camadas
 * históricas 1975-2008 trazem só ano + área.
 *
 * Fluxo (tolerante; uma camada em baixo não interrompe as restantes):
 *   1. GetFeature por camada → GeoJSON (srsName=EPSG:4326).
 *   2. archiveRaw() — snapshot do GeoJSON cru (max-extraction / independência).
 *   3. mapIcnf() — parser puro → EventBurnRecord[].
 *   4. upsertBurnEvents() — upsert idempotente (com colunas de hazards).
 *
 * fetch/sleep injetáveis para testes (sem rede, sem esperas reais). Cada pedido
 * tem AbortSignal.timeout(60s) — os GeoJSON anuais podem ser grandes — e um
 * delay polido entre camadas.
 */

import { archiveRaw } from "../../repo/source-files";
import { upsertBurnEvents } from "../../repo/events-burn";
import { mapIcnf, type EventBurnRecord, type IcnfFeatureCollection } from "./parse";

const SOURCE = "icnf.areas_ardidas";
const WFS_BASE = "https://si.icnf.pt/wfs/areas_ardidas";
const TIMEOUT_MS = 60_000;
const DELAY_MS = 1500;
const UPSERT_CHUNK = 1000;

const DEFAULT_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "application/json,*/*;q=0.8",
  "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
};

/** Camadas históricas agregadas (esquema mínimo: Ano + AreaHaSIG). */
const AGGREGATE_LAYERS = ["ardida_1975_1989", "ardida_1990_1999", "ardida_2000_2008"];

/** Primeiro ano com camada anual per-fire no WFS do ICNF. */
const FIRST_ANNUAL_YEAR = 2009;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Constrói a URL GetFeature (GeoJSON, EPSG:4326) para uma camada. */
function getFeatureUrl(layer: string): string {
  const p = new URLSearchParams({
    service: "WFS",
    version: "2.0.0",
    request: "GetFeature",
    typeNames: `BDG:${layer}`,
    outputFormat: "application/json",
    srsName: "EPSG:4326",
  });
  return `${WFS_BASE}?${p.toString()}`;
}

/** Lista as camadas a ingerir: anuais [from..to] + (opcionalmente) agregadas. */
export function buildLayers(opts: {
  fromYear: number;
  toYear: number;
  includeAggregate: boolean;
}): string[] {
  const layers: string[] = [];
  if (opts.includeAggregate) layers.push(...AGGREGATE_LAYERS);
  for (let y = opts.fromYear; y <= opts.toYear; y++) layers.push(`ardida_${y}`);
  return layers;
}

export interface IngestIcnfOptions {
  /** Primeiro ano anual a ingerir. Default: FIRST_ANNUAL_YEAR (2009). */
  fromYear?: number;
  /** Último ano anual a ingerir. Default: ano corrente. */
  toYear?: number;
  /** Inclui as camadas históricas agregadas (1975-2008). Default: true. */
  includeAggregate?: boolean;
  /** Camadas explícitas (override total de fromYear/toYear/includeAggregate). */
  layers?: string[];
  /** Limite de camadas a processar (proteção em testes). */
  maxLayers?: number;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  delayMs?: number;
  /** Quando false, não escreve snapshot cru (testes sem disco). */
  archive?: boolean;
}

export interface IngestIcnfResult {
  layers: number;          // camadas respondidas com sucesso
  fires: number;           // EventBurnRecords mapeados (pré-dedupe entre camadas)
  rows: number;            // linhas upsertadas (devolvido por upsertBurnEvents)
  filesArchived: number;   // snapshots crus gravados
}

/**
 * Ingestão principal das áreas ardidas ICNF.
 * Idempotente: o id determinístico (`icnf-<codSGIF>` ou `icnf-<featureId>`) faz
 * ON CONFLICT DO UPDATE na tabela `events`.
 */
export async function ingestIcnf(opts: IngestIcnfOptions = {}): Promise<IngestIcnfResult> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleepImpl = opts.sleepImpl ?? sleep;
  const delayMs = opts.delayMs ?? DELAY_MS;
  const archive = opts.archive ?? true;

  const currentYear = new Date().getFullYear();
  const fromYear = opts.fromYear ?? FIRST_ANNUAL_YEAR;
  const toYear = opts.toYear ?? currentYear;
  const includeAggregate = opts.includeAggregate ?? true;

  let layers =
    opts.layers && opts.layers.length > 0
      ? opts.layers
      : buildLayers({ fromYear, toYear, includeAggregate });
  if (opts.maxLayers != null) layers = layers.slice(0, opts.maxLayers);

  console.log(`[icnf] a processar ${layers.length} camadas (${layers[0]} … ${layers[layers.length - 1]})`);

  let okLayers = 0;
  let fires = 0;
  let filesArchived = 0;
  let rows = 0;
  const buffer: EventBurnRecord[] = [];

  const flush = async () => {
    if (buffer.length === 0) return;
    rows += await upsertBurnEvents(buffer);
    buffer.length = 0;
  };

  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i];
    if (i > 0) await sleepImpl(delayMs);
    const url = getFeatureUrl(layer);

    try {
      const res = await fetchImpl(url, {
        headers: DEFAULT_HEADERS,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) {
        console.warn(`[icnf] ${layer}: HTTP ${res.status} — ignorado`);
        continue;
      }
      const text = await res.text();
      okLayers++;

      // Snapshot cru ANTES de parsear (max-extraction / independência).
      if (archive) {
        try {
          await archiveRaw(
            {
              source: SOURCE,
              kind: "geojson",
              fileName: `${layer}.geojson`,
              url,
              meta: { layer },
            },
            Buffer.from(text, "utf-8"),
          );
          filesArchived++;
        } catch (err) {
          console.warn(`[icnf] ${layer}: archiveRaw falhou — ${(err as any)?.message ?? err}`);
        }
      }

      let fc: IcnfFeatureCollection;
      try {
        fc = JSON.parse(text) as IcnfFeatureCollection;
      } catch {
        console.warn(`[icnf] ${layer}: GeoJSON inválido — ignorado`);
        continue;
      }

      const recs = mapIcnf(fc);
      fires += recs.length;
      console.log(`[icnf] ${layer}: ${recs.length} áreas ardidas`);
      for (const r of recs) {
        buffer.push(r);
        if (buffer.length >= UPSERT_CHUNK) await flush();
      }
      await flush(); // descarrega no fim de cada camada
    } catch (err) {
      console.warn(`[icnf] ${layer} erro: ${(err as any)?.message ?? err}`);
    }
  }
  await flush();

  console.log(`[icnf] concluído — ${okLayers} camadas, ${filesArchived} snapshots, ${fires} áreas, ${rows} upsertadas`);
  return { layers: okLayers, fires, rows, filesArchived };
}
