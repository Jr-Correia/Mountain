import { sql } from "../db/client";
import { byGeocod } from "./muni-crosswalk";

const cache = new Map<string, string[]>();

/** DICOFRE + códigos INE alargados do concelho (NUTS/censos). */
export async function regionCodesForMuni(geocod: string): Promise<string[]> {
  const g = String(geocod).trim().padStart(4, "0");
  const hit = cache.get(g);
  if (hit) return hit;

  const codes = new Set<string>([g]);
  const cross = await byGeocod(g);
  if (cross) {
    const rows = await sql<{ region_code: string }[]>`
      SELECT region_code FROM (
        SELECT DISTINCT region_code, rc_len
        FROM region_code_dim
        WHERE region_norm = lower(${cross.municipio})
      ) t
      ORDER BY rc_len ASC
      LIMIT 16`;
    for (const r of rows) codes.add(r.region_code);
  }
  const suffixRows = await sql<{ region_code: string }[]>`
    SELECT DISTINCT region_code
    FROM region_code_dim
    WHERE region_code LIKE ${"%" + g}
      AND region_code ~ ${`^[0-9A-Za-z]{5,9}${g}$`}
    LIMIT 24`;
  for (const r of suffixRows) codes.add(r.region_code);

  const out = [...codes];
  cache.set(g, out);
  return out;
}

/** Melhor recorte concelho para um indicador (código mais curto com mais anos). */
export async function muniSliceForIndicator(
  geocod: string,
  indId: string,
): Promise<{ region_code: string; category: string } | null> {
  const g = String(geocod).trim().padStart(4, "0");
  const codes = await regionCodesForMuni(g);
  const [row] = await sql<{ region_code: string; category: string | null; years: number }[]>`
    SELECT region_code, category, count(DISTINCT period_year)::int AS years
    FROM indicator_values
    WHERE indicator_id = ${indId}
      AND region_code = ANY(${codes})
      AND value IS NOT NULL AND period_year IS NOT NULL
    GROUP BY 1, 2
    ORDER BY years DESC, length(region_code) ASC
    LIMIT 1`;
  return row ? { region_code: row.region_code, category: row.category ?? "" } : null;
}

/** DICOFRE (4 dígitos) no fim de códigos INE alargados (NUTS/censos). */
export function dicofreFromRegionCode(code: string): string | null {
  const m = String(code).match(/(\d{4})$/);
  return m?.[1] ?? null;
}

const NATIONAL_REGION_CODES = new Set(["PT", "1", "0", "00"]);

/** Mapeia códigos INE (4 dígitos ou alargados) → DICOFRE para fundir ondas do mesmo concelho. */
export async function buildRegionGeocodMap(regionCodes: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const unique = [...new Set(regionCodes.map(String))];
  for (const c of unique) {
    if (NATIONAL_REGION_CODES.has(c)) continue;
    if (/^\d{4}$/.test(c)) map.set(c, c);
  }
  const extended = unique.filter((c) => !map.has(c) && !NATIONAL_REGION_CODES.has(c));
  if (extended.length > 0) {
    const rows = await sql<{ region_code: string; geocod: string }[]>`
      SELECT DISTINCT ON (v.region_code) v.region_code, m.geocod
      FROM indicator_values v
      JOIN muni_crosswalk m ON lower(trim(v.region)) = lower(m.municipio)
      WHERE v.region_code = ANY(${extended})
        AND m.geocod IS NOT NULL`;
    for (const r of rows) map.set(r.region_code, r.geocod);
  }
  for (const c of extended) {
    if (map.has(c)) continue;
    const d = dicofreFromRegionCode(c);
    if (d) map.set(c, d);
  }
  return map;
}

/** DICOFRE canónico de um código de região (ou null se nacional/desconhecido). */
export function geocodForRegionCode(code: string, geocodMap: Map<string, string>): string | null {
  if (NATIONAL_REGION_CODES.has(code)) return null;
  if (/^\d{4}$/.test(code)) return code;
  const hit = geocodMap.get(code);
  if (hit) return hit;
  return dicofreFromRegionCode(code);
}

export function clearMuniRegionCodeCache(): void {
  cache.clear();
}
