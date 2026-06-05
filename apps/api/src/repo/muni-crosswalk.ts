import { sql } from "../db/client";

// ── domínio ───────────────────────────────────────────────────────────────────

export interface MuniCrosswalk {
  geocod: string;
  municipio: string;
  distrito: string;
  nuts3?: string | null;
  nuts2?: string | null;
  raw: Record<string, unknown>;
}

// ── escrita ───────────────────────────────────────────────────────────────────

const CHUNK = 1000;

/**
 * Upsert em lote de linhas do crosswalk.
 * Dedupe por geocod dentro do lote (o último vence). Devolve o nº de linhas
 * enviadas (após deduplicação). Idempotente via ON CONFLICT DO UPDATE.
 *
 * nuts2/nuts3: COALESCE preserva valor já presente quando o novo é null —
 * permite enriquecer NUTS num passo posterior sem apagar o que já lá está.
 */
export async function upsertMuniCrosswalk(rows: MuniCrosswalk[]): Promise<number> {
  if (rows.length === 0) return 0;

  const byGeocod = new Map<string, MuniCrosswalk>();
  for (const r of rows) byGeocod.set(r.geocod, r);
  const batch = [...byGeocod.values()];

  const records = batch.map((r) => ({
    geocod: r.geocod,
    municipio: r.municipio,
    distrito: r.distrito,
    nuts3: r.nuts3 ?? null,
    nuts2: r.nuts2 ?? null,
    raw: sql.json(r.raw as any),
  }));

  let n = 0;
  for (let i = 0; i < records.length; i += CHUNK) {
    const slice = records.slice(i, i + CHUNK);
    await sql`
      INSERT INTO muni_crosswalk ${sql(slice)}
      ON CONFLICT (geocod) DO UPDATE SET
        municipio   = EXCLUDED.municipio,
        distrito    = EXCLUDED.distrito,
        nuts3       = COALESCE(EXCLUDED.nuts3, muni_crosswalk.nuts3),
        nuts2       = COALESCE(EXCLUDED.nuts2, muni_crosswalk.nuts2),
        raw         = EXCLUDED.raw,
        ingested_at = now()`;
    n += slice.length;
  }
  return n;
}

// ── leitura / helpers de lookup ───────────────────────────────────────────────

function mapRow(r: any): MuniCrosswalk {
  return {
    geocod: r.geocod,
    municipio: r.municipio,
    distrito: r.distrito,
    nuts3: r.nuts3 ?? null,
    nuts2: r.nuts2 ?? null,
    raw: r.raw ?? {},
  };
}

/** Lookup por geocod (DICOFRE 4 dígitos). Tolera input não-normalizado. */
export async function byGeocod(geocod: string): Promise<MuniCrosswalk | null> {
  const g = String(geocod).trim().padStart(4, "0");
  const [row] = await sql`
    SELECT geocod, municipio, distrito, nuts3, nuts2, raw
    FROM muni_crosswalk WHERE geocod = ${g}`;
  return row ? mapRow(row) : null;
}

/**
 * Lookup por nome de município. Tenta correspondência exacta (case-insensitive)
 * e, em fallback, prefixo ILIKE. Devolve a melhor (e única, se exacta) ou null.
 * Para resolver contratos/eventos cujo município vem como texto livre.
 */
export async function byMunicipio(municipio: string): Promise<MuniCrosswalk | null> {
  const q = String(municipio).trim();
  if (!q) return null;

  // 1) Exacta (case-insensitive)
  const [exact] = await sql`
    SELECT geocod, municipio, distrito, nuts3, nuts2, raw
    FROM muni_crosswalk WHERE lower(municipio) = lower(${q}) LIMIT 1`;
  if (exact) return mapRow(exact);

  // 2) Prefixo (lida com sufixos/abreviaturas); só aceita se único
  const rows = await sql`
    SELECT geocod, municipio, distrito, nuts3, nuts2, raw
    FROM muni_crosswalk WHERE municipio ILIKE ${q + "%"} LIMIT 2`;
  return rows.length === 1 ? mapRow(rows[0]) : null;
}

/** Todas as linhas (ordenadas por geocod). Útil para joins em memória. */
export async function listMuniCrosswalk(): Promise<MuniCrosswalk[]> {
  const rows = await sql`
    SELECT geocod, municipio, distrito, nuts3, nuts2, raw
    FROM muni_crosswalk ORDER BY geocod`;
  return rows.map(mapRow);
}

export async function countMuniCrosswalk(): Promise<number> {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM muni_crosswalk`;
  return count as number;
}
