/**
 * Conector Turismo de Portugal (ArcGIS Hub) → tourism_establishments.
 *
 * Usa o adaptador REUTILIZÁVEL sources/arcgis-dcat/client.ts:
 *   fetchArcgisFeatures(featureServerUrl) → records[] (attributes + lat/lng)
 *
 * Sobre uma lista CURADA de datasets de alto valor (Alojamento Local,
 * Empreendimentos Turísticos, Agências de Viagens RNAVT, CASINOS e BINGOS),
 * para cada dataset: fetch features → archiveRaw (JSON cru) → map → upsert.
 * Tolerante: a falha de um dataset (ex: host de origem em baixo) NÃO interrompe
 * os restantes.
 *
 * Fonte (verificada ao vivo 2026-06-05):
 *   Feed DCAT-US: https://dadosabertos.turismodeportugal.pt/api/feed/dcat-us/1.1.json
 *   URLs FeatureServer canónicos das distribuições "ArcGIS GeoService".
 *
 * NOTA DE INFRA-ESTRUTURA: à data, o host de origem dos datasets AL/Casinos/Bingos/AVT
 * (servergeo.sgeconomia.gov.pt) está intermitentemente indisponível (ENOTFOUND).
 * Por isso cada dataset pode ter `featureServerUrl` primário + `mirrorUrls`
 * alternativos (ex: a cópia hospedada em services3.arcgis.com, que está acessível).
 * O conector tenta o primário e cai para os mirrors até obter features.
 */

import { archiveRaw } from "../../repo/source-files";
import { upsertTourismEstablishments } from "../../repo/tourism";
import {
  fetchArcgisFeatures,
  type ArcgisRecord,
  type FetchArcgisOpts,
} from "../arcgis-dcat/client";
import {
  mapTurismoFeature,
  type TourismEstablishment,
  type TurismoDatasetConfig,
} from "./parse";

export const TURISMO_DCAT_FEED =
  "https://dadosabertos.turismodeportugal.pt/api/feed/dcat-us/1.1.json";

const SOURCE_NAME = "turismo-portugal";

// Host de origem canónico (DCAT) — frequentemente em baixo.
const SERVERGEO = "https://servergeo.sgeconomia.gov.pt/arcgis/rest/services/TDP";
// Org ArcGIS Online do Turismo de Portugal (mirrors acessíveis).
const SERVICES3 =
  "https://services3.arcgis.com/zsNECm4tU3C372Ah/arcgis/rest/services";

// ── definição de um dataset curado ───────────────────────────────────────────────

export interface TurismoDataset {
  /** Slug interno estável (também usado no nome do ficheiro arquivado). */
  slug: string;
  /** Título humano (do feed DCAT). */
  title: string;
  /** URL primário do FeatureServer/MapServer (canónico do DCAT). */
  featureServerUrl: string;
  /** URLs alternativos a tentar se o primário falhar (mirrors). */
  mirrorUrls?: string[];
  /** Config de mapeamento de campos ArcGIS → linha de domínio. */
  config: TurismoDatasetConfig;
}

// Campos comuns de geografia partilhados por (quase) todos os datasets TdP.
const GEO = {
  municipalityFields: ["Concelho"],
  districtFields: ["Distrito"],
  latLongField: "LatLong",
};

/**
 * Lista CURADA de datasets de alto valor anti-corrupção.
 * Os nomes de campos em cada config foram VERIFICADOS ao vivo (2026-06-05) contra
 * o feed DCAT + metadata ArcGIS Hub de cada dataset.
 */
export const TURISMO_DATASETS: TurismoDataset[] = [
  {
    slug: "alojamento-local",
    title: "Estabelecimentos de Alojamento Local",
    featureServerUrl: `${SERVERGEO}/OpenData_AL/MapServer/6`,
    config: {
      kind: "alojamento-local",
      nameFields: ["Denominacao"],
      registrationFields: ["NrRNAL"],
      statusFields: ["Modalidade"],
      ...GEO,
    },
  },
  {
    slug: "empreendimentos-turisticos",
    title: "Empreendimentos Turísticos Existentes",
    featureServerUrl: `${SERVERGEO}/OpenData_ETExistentes/MapServer/0`,
    // Mirror acessível em ArcGIS Online (org do TdP).
    mirrorUrls: [`${SERVICES3}/ET_Existentes/FeatureServer/0`],
    config: {
      kind: "empreendimento",
      nameFields: ["Denominacao"],
      registrationFields: ["RNET"],
      statusFields: ["Situacao", "TipologiaET"],
      ...GEO,
    },
  },
  {
    slug: "agencias-viagens",
    title: "Agências de Viagens e Turismo (Balcões) — RNAVT",
    featureServerUrl: `${SERVERGEO}/OpenData_AVT/MapServer/9`,
    config: {
      kind: "agencia-viagens",
      nameFields: ["Denominacao", "Marca"],
      registrationFields: ["NrRNAVT"],
      ...GEO,
    },
  },
  {
    slug: "casinos",
    title: "Casinos",
    featureServerUrl: `${SERVERGEO}/OpenData_Casinos/MapServer/10`,
    config: {
      kind: "casino",
      nameFields: ["Denominacao"],
      // Sem nº de registo próprio → id por OBJECTID. Entidade exploradora é chave
      // de cruzamento (concessionária do jogo).
      statusFields: ["EntidadeExploradora"],
      ...GEO,
    },
  },
  {
    slug: "bingos",
    title: "Bingos",
    featureServerUrl: `${SERVERGEO}/OpenData_Bingos/MapServer/11`,
    config: {
      kind: "bingo",
      nameFields: ["Denominacao"],
      statusFields: ["EntidadeExploradora"],
      ...GEO,
    },
  },
];

// ── tipos ─────────────────────────────────────────────────────────────────────

export interface IngestTurismoOpts {
  /** Subconjunto de datasets a ingerir (default: todos os curados). */
  datasets?: TurismoDataset[];
  /** Registos por página (default 1000). */
  pageSize?: number;
  /** Teto de páginas por dataset. */
  maxPages?: number;
  /** Timeout por pedido em ms (default 30000). */
  timeoutMs?: number;
  /** Injecção de fetch para testes. */
  fetchImpl?: typeof fetch;
}

export interface TurismoDatasetResult {
  slug: string;
  featuresSeen: number;
  upserted: number;
  ok: boolean;
  error?: string;
}

export interface IngestTurismoResult {
  datasets: number;
  featuresSeen: number;
  upserted: number;
  failed: string[];
  perDataset: TurismoDatasetResult[];
}

// ── ingestão de um dataset (com fallback de mirrors) ─────────────────────────────

async function fetchWithFallback(
  ds: TurismoDataset,
  opts: FetchArcgisOpts,
): Promise<ArcgisRecord[]> {
  const urls = [ds.featureServerUrl, ...(ds.mirrorUrls ?? [])];
  let lastErr: unknown = null;
  for (const url of urls) {
    try {
      const recs = await fetchArcgisFeatures(url, opts);
      if (recs.length > 0) return recs;
      // Sucesso mas vazio: regista e tenta o próximo mirror (pode ser host vivo
      // mas layer errada); se for o único, devolve vazio.
      lastErr = new Error("0 features");
    } catch (e) {
      lastErr = e;
      console.warn(`[turismo] ${ds.slug}: falha em ${url} — ${(e as Error)?.message}`);
    }
  }
  if (lastErr && (lastErr as Error).message !== "0 features") throw lastErr;
  return [];
}

// ── ingestão principal ──────────────────────────────────────────────────────────

/**
 * Ingere os datasets curados do Turismo de Portugal.
 * Por cada dataset (tolerante a falhas individuais):
 *   1. fetchArcgisFeatures (com fallback de mirrors);
 *   2. archiveRaw das features cruas (preservação máxima / independência);
 *   3. map → TourismEstablishment[] e upsert.
 */
export async function ingestTurismo(
  opts: IngestTurismoOpts = {},
): Promise<IngestTurismoResult> {
  const datasets = opts.datasets ?? TURISMO_DATASETS;
  const fetchOpts: FetchArcgisOpts = {
    pageSize: opts.pageSize ?? 1000,
    maxPages: opts.maxPages,
    timeoutMs: opts.timeoutMs ?? 30_000,
    fetchImpl: opts.fetchImpl ?? fetch,
  };

  let featuresSeen = 0;
  let upserted = 0;
  const failed: string[] = [];
  const perDataset: TurismoDatasetResult[] = [];

  console.log(`[turismo] início — ${datasets.length} datasets`);

  for (const ds of datasets) {
    try {
      const records = await fetchWithFallback(ds, fetchOpts);
      featuresSeen += records.length;

      // archiveRaw das features cruas — independência face ao serviço.
      if (records.length > 0) {
        try {
          const now = new Date();
          const payload = Buffer.from(
            JSON.stringify({ slug: ds.slug, count: records.length, records }),
            "utf8",
          );
          await archiveRaw(
            {
              source: SOURCE_NAME,
              kind: "arcgis-features-json",
              fileName: `${now.toISOString().slice(0, 10)}-${ds.slug}.json`,
              url: ds.featureServerUrl,
              meta: { slug: ds.slug, title: ds.title, count: records.length },
            },
            payload,
            now,
          );
        } catch (e) {
          console.warn(`[turismo] archiveRaw falhou para "${ds.slug}": ${(e as any)?.message}`);
        }
      }

      const rows: TourismEstablishment[] = [];
      for (const rec of records) {
        const row = mapTurismoFeature(rec.attributes, ds.config, {
          lat: rec.lat,
          lng: rec.lng,
        });
        if (row) rows.push(row);
      }

      let n = 0;
      if (rows.length > 0) n = await upsertTourismEstablishments(rows);
      upserted += n;
      perDataset.push({ slug: ds.slug, featuresSeen: records.length, upserted: n, ok: true });
      console.log(`[turismo] ${ds.slug} — ${records.length} features, ${n} upserted`);
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      failed.push(ds.slug);
      perDataset.push({ slug: ds.slug, featuresSeen: 0, upserted: 0, ok: false, error: msg });
      console.error(`[turismo] dataset "${ds.slug}" falhou: ${msg}`);
    }
  }

  console.log(
    `[turismo] concluído — datasets=${datasets.length}, features=${featuresSeen}, upserted=${upserted}, falhas=${failed.length}`,
  );

  return { datasets: datasets.length, featuresSeen, upserted, failed, perDataset };
}
