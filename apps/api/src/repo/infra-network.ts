import { sql } from "../db/client";
import type { InfraNetworkRow } from "../sources/infra-pt/parse";

/**
 * Repositório de infra_network — rede nacional da Infraestruturas de Portugal
 * (estações/apeadeiros ferroviários; extensível a outros nós da malha).
 * Bulk upsert idempotente por id ("ip:estacoes:<kind>:<name>:<line>").
 */

const CHUNK = 1000;

/**
 * Upsert em lotes (postgres.js bulk INSERT + ON CONFLICT). Dedupe por id dentro
 * do lote (o último vence) — um bulk INSERT não pode tocar a mesma linha 2×.
 * Idempotente. Devolve o total de linhas enviadas ao Postgres.
 */
export async function upsertInfraNetwork(rows: InfraNetworkRow[]): Promise<number> {
  const byId = new Map<string, InfraNetworkRow>();
  for (const r of rows) byId.set(r.id, r);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((r) => ({
      id: r.id,
      source: r.source,
      dataset: r.dataset,
      kind: r.kind,
      name: r.name,
      line: r.line ?? null,
      status: r.status ?? null,
      parish: r.parish ?? null,
      municipality: r.municipality ?? null,
      district: r.district ?? null,
      lat: r.lat ?? null,
      lng: r.lng ?? null,
      raw: sql.json(r.raw as any),
    }));
    await sql`
      INSERT INTO infra_network ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        source       = EXCLUDED.source,
        dataset      = EXCLUDED.dataset,
        kind         = EXCLUDED.kind,
        name         = EXCLUDED.name,
        line         = EXCLUDED.line,
        status       = EXCLUDED.status,
        parish       = EXCLUDED.parish,
        municipality = EXCLUDED.municipality,
        district     = EXCLUDED.district,
        lat          = EXCLUDED.lat,
        lng          = EXCLUDED.lng,
        raw          = EXCLUDED.raw,
        ingested_at  = now()`;
    total += chunk.length;
  }
  return total;
}

/** Contagem total. */
export async function countInfraNetwork(): Promise<number> {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM infra_network`;
  return count as number;
}

/** Contagem por tipo (kind). */
export async function countInfraNetworkByKind(): Promise<Record<string, number>> {
  const rows = await sql`
    SELECT kind, count(*)::int AS count
    FROM infra_network GROUP BY kind ORDER BY kind`;
  const out: Record<string, number> = {};
  for (const r of rows) out[r.kind as string] = r.count as number;
  return out;
}

/** Lookup por município (join key com muni_crosswalk / contracts, case-insensitive). */
export async function byMunicipality(municipality: string): Promise<InfraNetworkRow[]> {
  const rows = await sql`
    SELECT id, source, dataset, kind, name, line, status, parish, municipality, district, lat, lng, raw
    FROM infra_network
    WHERE lower(municipality) = lower(${municipality})
    ORDER BY line NULLS LAST, name`;
  return rows.map(mapRow);
}

/** Lookup por linha ferroviária (ex: "Linha do Norte"). */
export async function byLine(line: string): Promise<InfraNetworkRow[]> {
  const rows = await sql`
    SELECT id, source, dataset, kind, name, line, status, parish, municipality, district, lat, lng, raw
    FROM infra_network
    WHERE line = ${line}
    ORDER BY name`;
  return rows.map(mapRow);
}

function mapRow(r: any): InfraNetworkRow {
  return {
    id: r.id,
    source: r.source,
    dataset: r.dataset,
    kind: r.kind,
    name: r.name,
    line: r.line ?? null,
    status: r.status ?? null,
    parish: r.parish ?? null,
    municipality: r.municipality ?? null,
    district: r.district ?? null,
    lat: r.lat != null ? Number(r.lat) : null,
    lng: r.lng != null ? Number(r.lng) : null,
    raw: r.raw ?? {},
  };
}
