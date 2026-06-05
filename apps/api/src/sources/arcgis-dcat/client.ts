/**
 * Adaptador REUTILIZÁVEL para fontes ArcGIS Hub / DCAT-US + ArcGIS REST FeatureServer.
 *
 * Qualquer portal ArcGIS Hub (Esri Open Data) expõe:
 *   1. Um feed DCAT-US 1.1 em JSON (catálogo de datasets), tipicamente em
 *      <baseUrl>/api/feed/dcat-us/1.1.json — cada dataset tem `title` e uma lista
 *      de `distribution`, onde a distribuição "ArcGIS GeoServices REST API" aponta
 *      para um FeatureServer/MapServer.
 *   2. Os dados em si num ArcGIS REST FeatureServer (ou MapServer), consultáveis via
 *      <featureServerUrl>/<layer>/query?where=1=1&outFields=*&f=json
 *      com paginação por resultOffset / resultRecordCount e o flag
 *      exceededTransferLimit a indicar que há mais páginas.
 *
 * Este módulo é genérico (serve Turismo de Portugal, APA, ICNF, etc.) e só faz IO
 * de rede — não conhece nenhum schema de domínio nem toca na BD. Ambos os métodos
 * têm timeout (AbortSignal.timeout) e paginação.
 */

// ── tipos DCAT ──────────────────────────────────────────────────────────────────

export interface DcatDistribution {
  "@type"?: string;
  title?: string;
  format?: string;
  mediaType?: string;
  accessURL?: string;
  downloadURL?: string;
  [k: string]: unknown;
}

export interface DcatDataset {
  "@type"?: string;
  identifier?: string;
  landingPage?: string;
  title?: string;
  description?: string;
  modified?: string;
  distribution?: DcatDistribution[];
  /** URL do FeatureServer/MapServer extraída das distribuições (conveniência). */
  featureServerUrl?: string | null;
  [k: string]: unknown;
}

export interface DcatFeed {
  "@type"?: string;
  dataset?: DcatDataset[];
  [k: string]: unknown;
}

// ── tipos de feature ────────────────────────────────────────────────────────────

export interface ArcgisRecord {
  /** Atributos da feature (o payload de domínio). */
  attributes: Record<string, unknown>;
  /** Latitude WGS84 derivada da geometria, se disponível e convertível. */
  lat: number | null;
  /** Longitude WGS84 derivada da geometria, se disponível e convertível. */
  lng: number | null;
  /** Geometria crua tal como vem do ArcGIS (x/y em mercator, ou rings/paths). */
  geometry?: unknown;
}

// ── helpers de URL ──────────────────────────────────────────────────────────────

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_PAGE_SIZE = 1000;
const FEED_PATH = "/api/feed/dcat-us/1.1.json";

const UA =
  "Mozilla/5.0 (compatible; MountainResearchBot/1.0; +anti-corruption OSINT)";

/** Detecta numa lista de distribuições o URL ArcGIS REST (Feature/MapServer). */
export function pickFeatureServerUrl(
  distributions: DcatDistribution[] | undefined,
): string | null {
  for (const d of distributions ?? []) {
    const u = d.accessURL || d.downloadURL || "";
    if (/\/(?:Feature|Map)Server(?:\/\d+)?\/?($|\?)/i.test(u)) return u;
  }
  return null;
}

/**
 * Normaliza um URL de FeatureServer/MapServer para o endpoint /query de uma layer.
 * - Se o URL já termina numa layer (".../FeatureServer/6"), usa essa layer.
 * - Se termina no serviço (".../FeatureServer"), acrescenta o índice `layer`.
 * Devolve sempre ".../<layer>/query".
 */
export function buildQueryUrl(
  featureServerUrl: string,
  layer = 0,
  params: Record<string, string | number> = {},
): string {
  let base = featureServerUrl.trim().replace(/\/+$/, "").replace(/\/query$/i, "");
  // Já inclui índice de layer? (termina em /Server/<n>)
  const hasLayer = /\/(?:Feature|Map)Server\/\d+$/i.test(base);
  if (!hasLayer) base = `${base}/${layer}`;
  const u = new URL(`${base}/query`);
  const merged: Record<string, string | number> = {
    where: "1=1",
    outFields: "*",
    f: "json",
    ...params,
  };
  for (const [k, v] of Object.entries(merged)) u.searchParams.set(k, String(v));
  return u.toString();
}

// ── conversão de geometria (Web Mercator → WGS84) ────────────────────────────────

const R_MAJOR = 6378137.0;

/** Converte X (metros, EPSG:3857) → longitude WGS84. */
export function mercatorXToLng(x: number): number {
  return (x / R_MAJOR) * (180 / Math.PI);
}

/** Converte Y (metros, EPSG:3857) → latitude WGS84. */
export function mercatorYToLat(y: number): number {
  return (Math.atan(Math.exp(y / R_MAJOR)) * 2 - Math.PI / 2) * (180 / Math.PI);
}

/**
 * Extrai lat/lng WGS84 da geometria de uma feature de ponto ArcGIS.
 * Suporta x/y em graus (|x|<=180, |y|<=90) ou em Web Mercator (valores grandes).
 * Para geometrias não-ponto, devolve { lat: null, lng: null }.
 */
export function geometryToLatLng(
  geometry: unknown,
  spatialReference?: { wkid?: number; latestWkid?: number },
): { lat: number | null; lng: number | null } {
  const g = geometry as { x?: unknown; y?: unknown } | null | undefined;
  if (!g || typeof g.x !== "number" || typeof g.y !== "number") {
    return { lat: null, lng: null };
  }
  const x = g.x;
  const y = g.y;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { lat: null, lng: null };

  const wkid = spatialReference?.latestWkid ?? spatialReference?.wkid;
  const looksLikeDegrees =
    wkid === 4326 || (Math.abs(x) <= 180 && Math.abs(y) <= 90);
  if (looksLikeDegrees) return { lat: y, lng: x };

  // Assume Web Mercator (3857 / 102100).
  return { lat: mercatorYToLat(y), lng: mercatorXToLng(x) };
}

// ── fetch JSON com timeout ───────────────────────────────────────────────────────

async function fetchJson(
  url: string,
  timeoutMs: number,
  fetchImpl: typeof fetch,
): Promise<any> {
  const res = await fetchImpl(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} em ${url}`);
  }
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`resposta não-JSON em ${url}`);
  }
  // O ArcGIS devolve HTTP 200 com { error: { code, message } } em falhas lógicas.
  if (json && typeof json === "object" && json.error) {
    const e = json.error;
    throw new Error(`ArcGIS error ${e.code ?? "?"}: ${e.message ?? "desconhecido"} em ${url}`);
  }
  return json;
}

// ── API pública ──────────────────────────────────────────────────────────────────

export interface FetchDcatOpts {
  timeoutMs?: number;
  /** Injecção de fetch para testes. */
  fetchImpl?: typeof fetch;
}

/**
 * Lê um feed DCAT-US de um portal ArcGIS Hub e devolve a lista de datasets,
 * cada um enriquecido com `featureServerUrl` (o URL ArcGIS REST extraído das
 * distribuições, ou null se o dataset não tiver um).
 *
 * `baseUrl` pode ser:
 *   - o URL completo do feed (".../api/feed/dcat-us/1.1.json"), ou
 *   - a base do portal ("https://dadosabertos.turismodeportugal.pt"), caso em que
 *     o caminho do feed é acrescentado automaticamente.
 */
export async function fetchDcatFeed(
  baseUrl: string,
  opts: FetchDcatOpts = {},
): Promise<DcatDataset[]> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = opts.fetchImpl ?? fetch;

  const feedUrl = /dcat-us/i.test(baseUrl)
    ? baseUrl
    : baseUrl.replace(/\/+$/, "") + FEED_PATH;

  const feed = (await fetchJson(feedUrl, timeoutMs, fetchImpl)) as DcatFeed;
  const datasets = Array.isArray(feed?.dataset) ? feed.dataset : [];
  return datasets.map((d) => ({
    ...d,
    featureServerUrl: pickFeatureServerUrl(d.distribution),
  }));
}

export interface FetchArcgisOpts {
  /** Nº de registos por página (default 1000). */
  pageSize?: number;
  /** Índice da layer quando o URL aponta para o serviço (default 0). */
  layer?: number;
  /** Timeout por pedido em ms (default 30000). */
  timeoutMs?: number;
  /** Teto de páginas para evitar loops infinitos (default 1000). */
  maxPages?: number;
  /** where clause (default "1=1"). */
  where?: string;
  /** Injecção de fetch para testes. */
  fetchImpl?: typeof fetch;
}

/**
 * Lê TODAS as features de uma layer ArcGIS REST FeatureServer/MapServer, paginando
 * por resultOffset/resultRecordCount até a página vir vazia ou o servidor deixar de
 * sinalizar exceededTransferLimit. Devolve um ArcgisRecord[] (attributes + lat/lng).
 *
 * Tolerante a `exceededTransferLimit`: continua enquanto vierem features OU o flag
 * estiver a true. Para quando uma página vem sem features.
 */
export async function fetchArcgisFeatures(
  featureServerUrl: string,
  opts: FetchArcgisOpts = {},
): Promise<ArcgisRecord[]> {
  const pageSize = opts.pageSize ?? DEFAULT_PAGE_SIZE;
  const layer = opts.layer ?? 0;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxPages = opts.maxPages ?? 1000;
  const where = opts.where ?? "1=1";
  const fetchImpl = opts.fetchImpl ?? fetch;

  const out: ArcgisRecord[] = [];
  let offset = 0;

  for (let page = 0; page < maxPages; page++) {
    const url = buildQueryUrl(featureServerUrl, layer, {
      where,
      outFields: "*",
      f: "json",
      resultOffset: offset,
      resultRecordCount: pageSize,
    });
    const json = await fetchJson(url, timeoutMs, fetchImpl);
    const features: any[] = Array.isArray(json?.features) ? json.features : [];
    if (features.length === 0) break;

    const sr = json?.spatialReference as
      | { wkid?: number; latestWkid?: number }
      | undefined;

    for (const f of features) {
      const attributes = (f?.attributes ?? {}) as Record<string, unknown>;
      const { lat, lng } = geometryToLatLng(f?.geometry, sr);
      out.push({ attributes, lat, lng, geometry: f?.geometry });
    }

    // Continua se o servidor sinaliza mais dados OU se a página veio cheia.
    const more = json?.exceededTransferLimit === true || features.length >= pageSize;
    if (!more) break;
    offset += features.length;
  }

  return out;
}
