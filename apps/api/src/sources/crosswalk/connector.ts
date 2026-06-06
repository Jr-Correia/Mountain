/**
 * Conector do crosswalk município ↔ geocod ↔ distrito ↔ NUTS.
 *
 * Fluxo:
 *  1. fetch da GEO API PT (/municipios/freguesias) — fonte leve e estável.
 *  2. archiveRaw — snapshot dos bytes crus em disco + source_files.
 *  3. mapCrosswalk — mapeamento puro → linhas do crosswalk (distrito via DICOFRE).
 *  4. upsertMuniCrosswalk — persiste em muni_crosswalk (idempotente).
 *
 * Fallback robusto: se a GEO API falhar (rede/limite), enriquece a partir dos
 * pares geocod↔município já presentes em indicator_values (len 4) — dados que
 * extraímos do próprio INE. Assim o crosswalk constrói-se sempre que haja INE.
 */

import { archiveRaw } from "../../repo/source-files";
import { upsertMuniCrosswalk } from "../../repo/muni-crosswalk";
import type { MuniCrosswalk } from "../../repo/muni-crosswalk";
import { fetchCrosswalkSource, CROSSWALK_SOURCE_URL } from "./client";
import { mapCrosswalk } from "./parse";
import type { MuniCrosswalkRow } from "./parse";
import { distritoForGeocod } from "./distritos";
import { sql } from "../../db/client";

export interface BuildResult {
  rows: number;
  source: "geoapi" | "ine-fallback";
}

/**
 * Constrói/actualiza o crosswalk. Devolve { rows, source }.
 * Não relança erros de rede — cai no fallback INE e, se esse também falhar,
 * devolve { rows: 0 }.
 */
export async function buildMuniCrosswalk(): Promise<BuildResult> {
  // ── Caminho primário: GEO API PT ────────────────────────────────────────────
  try {
    const { url, bytes, records } = await fetchCrosswalkSource();

    await archiveRaw(
      {
        source: "crosswalk",
        kind: "json",
        fileName: `geoapi-municipios-freguesias-${new Date().toISOString().slice(0, 10)}.json`,
        url,
      },
      Buffer.from(bytes),
    );

    const mapped: MuniCrosswalkRow[] = mapCrosswalk(records as any);
    if (mapped.length > 0) {
      const n = await upsertMuniCrosswalk(mapped);
      console.log(`[crosswalk] GEO API PT — ${n} municípios upserted`);
      return { rows: n, source: "geoapi" };
    }
    console.warn("[crosswalk] GEO API PT devolveu 0 linhas mapeadas — fallback INE");
  } catch (err) {
    console.warn(
      `[crosswalk] GEO API PT falhou (${(err as any)?.message ?? err}) — fallback INE`,
    );
  }

  // ── Fallback: pares geocod↔município já extraídos do INE ────────────────────
  try {
    const rows = await buildFromIneRegions();
    if (rows.length === 0) {
      console.warn("[crosswalk] fallback INE: 0 municípios (sem indicator_values len 4)");
      return { rows: 0, source: "ine-fallback" };
    }
    const n = await upsertMuniCrosswalk(rows);
    console.log(`[crosswalk] fallback INE — ${n} municípios upserted`);
    return { rows: n, source: "ine-fallback" };
  } catch (err) {
    console.warn(`[crosswalk] fallback INE falhou: ${(err as any)?.message ?? err}`);
    return { rows: 0, source: "ine-fallback" };
  }
}

/**
 * Constrói linhas do crosswalk a partir de indicator_values: pares distintos
 * (region_code de 4 dígitos numéricos ↔ region) são geocod↔município do INE.
 * O distrito vem da tabela DICOFRE estática (prefixo 2 díg.).
 */
async function buildFromIneRegions(): Promise<MuniCrosswalk[]> {
  const pairs = await sql<{ region_code: string; region: string }[]>`
    SELECT region_code, region
    FROM (
      SELECT region_code, region,
             row_number() OVER (PARTITION BY region_code ORDER BY count(*) DESC) AS rn
      FROM indicator_values
      WHERE region_code ~ '^[0-9]{4}$' AND region IS NOT NULL AND region <> ''
      GROUP BY region_code, region
    ) t
    WHERE rn = 1`;

  const out: MuniCrosswalk[] = [];
  for (const p of pairs) {
    const geocod = p.region_code;
    const dist = distritoForGeocod(geocod);
    if (!dist) continue; // prefixo não-município (ex.: NUTS) → ignora
    out.push({
      geocod,
      municipio: p.region.trim(),
      distrito: dist.nome,
      nuts3: null,
      nuts2: dist.nuts2,
      raw: { source: "ine:indicator_values", region_code: geocod, distrito_codigo: geocod.slice(0, 2) },
    });
  }
  return out;
}

export { CROSSWALK_SOURCE_URL };
