import { sql } from "../db/client";

/**
 * Repositório de infrastructure_poi (OSM/Overpass — inventário físico de
 * infraestrutura de Portugal). Bulk upsert idempotente por id ("osm:<type>:<id>").
 */

export interface InfraPoi {
  id: string; // "osm:<type>:<id>"
  osmType: string; // node | way | relation
  osmId: number;
  category: string;
  name: string | null;
  municipality: string | null;
  lat: number | null;
  lng: number | null;
  tags: Record<string, unknown>;
  raw: Record<string, unknown>;
}

const CHUNK = 1000;

/**
 * Upsert em lotes de 1 000 registos (postgres.js bulk INSERT + ON CONFLICT).
 * Dedupe por id dentro do lote (o último vence) — um bulk INSERT não pode tocar
 * a mesma linha 2×. Idempotente. Devolve o total de linhas enviadas ao Postgres.
 */
export async function upsertInfraPoi(pois: InfraPoi[]): Promise<number> {
  const byId = new Map<string, InfraPoi>();
  for (const p of pois) byId.set(p.id, p);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((p) => ({
      id: p.id,
      osm_type: p.osmType,
      osm_id: p.osmId,
      category: p.category,
      name: p.name ?? null,
      municipality: p.municipality ?? null,
      lat: p.lat ?? null,
      lng: p.lng ?? null,
      tags: sql.json(p.tags as any),
      raw: sql.json(p.raw as any),
    }));
    await sql`
      INSERT INTO infrastructure_poi ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        osm_type     = EXCLUDED.osm_type,
        osm_id       = EXCLUDED.osm_id,
        category     = EXCLUDED.category,
        name         = EXCLUDED.name,
        municipality = EXCLUDED.municipality,
        lat          = EXCLUDED.lat,
        lng          = EXCLUDED.lng,
        tags         = EXCLUDED.tags,
        raw          = EXCLUDED.raw,
        ingested_at  = now()`;
    total += chunk.length;
  }
  return total;
}

/** Contagem total (útil para testes e relatórios). */
export async function countInfraPoi(): Promise<number> {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM infrastructure_poi`;
  return count as number;
}

/** Contagem por categoria. */
export async function countInfraPoiByCategory(): Promise<Record<string, number>> {
  const rows = await sql`
    SELECT category, count(*)::int AS count
    FROM infrastructure_poi GROUP BY category ORDER BY category`;
  const out: Record<string, number> = {};
  for (const r of rows) out[r.category as string] = r.count as number;
  return out;
}

/** Lookup por categoria. */
export async function byCategory(category: string): Promise<InfraPoi[]> {
  const rows = await sql`
    SELECT id, osm_type, osm_id, category, name, municipality, lat, lng, tags, raw
    FROM infrastructure_poi
    WHERE category = ${category}
    ORDER BY municipality NULLS LAST, name NULLS LAST`;
  return rows.map(mapRow);
}

/** Lookup por município (join key com muni_crosswalk, case-insensitive). */
export async function byMunicipality(municipality: string): Promise<InfraPoi[]> {
  const rows = await sql`
    SELECT id, osm_type, osm_id, category, name, municipality, lat, lng, tags, raw
    FROM infrastructure_poi
    WHERE lower(municipality) = lower(${municipality})
    ORDER BY category, name NULLS LAST`;
  return rows.map(mapRow);
}

function mapRow(r: any): InfraPoi {
  return {
    id: r.id,
    osmType: r.osm_type,
    osmId: typeof r.osm_id === "bigint" ? Number(r.osm_id) : Number(r.osm_id),
    category: r.category,
    name: r.name ?? null,
    municipality: r.municipality ?? null,
    lat: r.lat != null ? Number(r.lat) : null,
    lng: r.lng != null ? Number(r.lng) : null,
    tags: r.tags ?? {},
    raw: r.raw ?? {},
  };
}
