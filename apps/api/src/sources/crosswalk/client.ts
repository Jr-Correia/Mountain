/**
 * Cliente fino para a GEO API PT (json.geoapi.pt) — mapa administrativo oficial
 * de Portugal (CAOP). Endpoint usado:
 *
 *   GET /municipios/freguesias?json=1
 *     → [{ nome, dtmn, codigoine, freguesias[] }, …]  (308 municípios, ~90 KB)
 *
 * É o endpoint leve e estável (sem geometria) que dá o geocod (DICOFRE 4 díg.)
 * de cada município. Tolerante: erro de rede/limite → lança (o connector trata).
 */

const BASE = process.env.GEOAPI_BASE ?? "https://json.geoapi.pt";
const UA = "Mozilla/5.0 (compatible; MountainBot/1.0; +https://github.com/Jr-Correia/Mountain)";

export const CROSSWALK_SOURCE_URL = `${BASE}/municipios/freguesias?json=1`;

export interface FetchedCrosswalk {
  url: string;
  bytes: Uint8Array;
  records: Record<string, unknown>[];
}

/**
 * Descarrega o endpoint freguesias e devolve bytes crus + records parseados.
 * Lança em HTTP != 200, payload não-array, ou resposta de limite de pedidos.
 */
export async function fetchCrosswalkSource(): Promise<FetchedCrosswalk> {
  const url = CROSSWALK_SOURCE_URL;
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`GEO API PT HTTP ${res.status} — ${url}`);

  const arrBuf = await res.arrayBuffer();
  const bytes = new Uint8Array(arrBuf);
  const text = new TextDecoder().decode(bytes);

  // A GEO API responde 200 com { msg: "...limit of free requests..." } quando rate-limited.
  if (text.includes("limit of free requests")) {
    throw new Error("GEO API PT: limite de pedidos gratuitos atingido");
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("GEO API PT: resposta não é JSON válido");
  }
  if (!Array.isArray(json)) {
    throw new Error("GEO API PT: payload inesperado (esperava array de municípios)");
  }

  return { url, bytes, records: json as Record<string, unknown>[] };
}
