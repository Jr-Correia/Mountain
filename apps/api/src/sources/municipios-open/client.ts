/**
 * Cliente fino para portais municipais abertos — dois protocolos:
 *
 * CKAN (opendata.porto.digital, dadosabertos.cascais.pt, …)
 *   - ckanCsvResource(baseUrl, datasetId, resourceId) → raw CSV string
 *   - ckanDatastore(baseUrl, resourceId, limit) → records[] via /api/3/action/datastore_search
 *     (fallback: muitos portais têm datastore_active=true mas o endpoint retorna 404)
 *
 * Opendatasoft v1 e v2 (data.cascais.pt, ePortugal, …)
 *   - odsRecords(baseUrl, dataset, rows) → records[] (normaliza v1 e v2 para o mesmo array)
 *
 * Todas as funções são tolerantes: erro de rede → devolve [] / "".
 */

const UA = "Mozilla/5.0 (compatible; MountainBot/1.0; +https://github.com/Jr-Correia/Mountain)";

// ── helpers internos ─────────────────────────────────────────────────────────

async function safeFetch(url: string): Promise<Response | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/json, text/csv, */*" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      console.warn(`[municipios-open] HTTP ${res.status} — ${url}`);
      return null;
    }
    return res;
  } catch (err) {
    console.warn(`[municipios-open] fetch error — ${url}:`, (err as any)?.message ?? err);
    return null;
  }
}

// ── CKAN ─────────────────────────────────────────────────────────────────────

/**
 * Tenta o endpoint CKAN datastore_search.
 * Muitos portais municipais têm `datastore_active=true` mas o endpoint 404;
 * nesse caso devolve [].
 */
export async function ckanDatastore(
  baseUrl: string,
  resourceId: string,
  limit = 500,
): Promise<Record<string, unknown>[]> {
  const url = `${baseUrl.replace(/\/$/, "")}/api/3/action/datastore_search?resource_id=${encodeURIComponent(resourceId)}&limit=${limit}`;
  const res = await safeFetch(url);
  if (!res) return [];
  try {
    const json = (await res.json()) as any;
    if (json?.success && Array.isArray(json?.result?.records)) {
      return json.result.records as Record<string, unknown>[];
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Faz download directo do CSV de um recurso CKAN e devolve o texto cru.
 * downloadUrl é o campo `url` no objecto resource do CKAN.
 */
export async function ckanCsvDownload(downloadUrl: string): Promise<string> {
  const res = await safeFetch(downloadUrl);
  if (!res) return "";
  try {
    return await res.text();
  } catch {
    return "";
  }
}

/**
 * Parse CSV tolerante: devolve array de objectos com os cabeçalhos como chaves.
 * Suporta delimitadores ',' e ';'. Remove aspas simples e duplas dos valores.
 */
export function parseCsvRecords(csv: string): Record<string, string>[] {
  const lines = csv.trim().split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  // Detectar delimitador: conta ',' vs ';' na primeira linha
  const header = lines[0]!;
  const delim = (header.match(/;/g) ?? []).length >= (header.match(/,/g) ?? []).length ? ";" : ",";

  const unquote = (s: string) =>
    s
      .trim()
      .replace(/^['"]|['"]$/g, "")
      .trim();

  const headers = header.split(delim).map(unquote);
  const records: Record<string, string>[] = [];

  for (let i = 1; i < lines.length; i++) {
    const parts = lines[i]!.split(delim).map(unquote);
    const row: Record<string, string> = {};
    for (let j = 0; j < headers.length; j++) {
      row[headers[j]!] = parts[j] ?? "";
    }
    records.push(row);
  }
  return records;
}

// ── Opendatasoft ─────────────────────────────────────────────────────────────

/**
 * Normaliza resposta ODS v1 (`records[].fields`) para array plano.
 */
function normalizeOdsV1(json: any): Record<string, unknown>[] {
  if (!Array.isArray(json?.records)) return [];
  return json.records
    .map((r: any) => (typeof r?.fields === "object" ? r.fields : null))
    .filter(Boolean) as Record<string, unknown>[];
}

/**
 * Normaliza resposta ODS v2 (`results[]`) para array plano.
 */
function normalizeOdsV2(json: any): Record<string, unknown>[] {
  if (!Array.isArray(json?.results)) return [];
  return json.results as Record<string, unknown>[];
}

/**
 * Tenta ODS v2 `/api/explore/v2.1/catalog/datasets/{dataset}/records` primeiro,
 * depois v1 `/api/records/1.0/search/?dataset={dataset}` como fallback.
 * Devolve array de registos (cada um é um objecto plano com os campos do dataset).
 */
export async function odsRecords(
  baseUrl: string,
  dataset: string,
  rows = 500,
): Promise<Record<string, unknown>[]> {
  const base = baseUrl.replace(/\/$/, "");

  // Tentar v2
  const urlV2 = `${base}/api/explore/v2.1/catalog/datasets/${encodeURIComponent(dataset)}/records?limit=${rows}`;
  const resV2 = await safeFetch(urlV2);
  if (resV2) {
    try {
      const json = await resV2.json();
      const recs = normalizeOdsV2(json);
      if (recs.length > 0) return recs;
    } catch {
      // continua para v1
    }
  }

  // Fallback v1
  const urlV1 = `${base}/api/records/1.0/search/?dataset=${encodeURIComponent(dataset)}&rows=${rows}`;
  const resV1 = await safeFetch(urlV1);
  if (resV1) {
    try {
      const json = await resV1.json();
      return normalizeOdsV1(json);
    } catch {
      return [];
    }
  }

  return [];
}
