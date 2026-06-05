import { sql } from "../db/client";
import type { TourismEstablishment } from "../sources/turismo/parse";

export type { TourismEstablishment } from "../sources/turismo/parse";

const CHUNK = 1000;

/**
 * Upsert em lote de estabelecimentos turísticos.
 * Dedupe por id dentro do lote (um bulk INSERT não pode tocar a mesma linha 2×).
 * Devolve o nº de linhas enviadas ao Postgres (após deduplicação).
 */
export async function upsertTourismEstablishments(
  rows: TourismEstablishment[],
): Promise<number> {
  // Dedupe por id (último vence — alinhado com os restantes repos).
  const byId = new Map<string, TourismEstablishment>();
  for (const r of rows) byId.set(r.id, r);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const slice = batch.slice(i, i + CHUNK).map((r) => ({
      id: r.id,
      kind: r.kind,
      name: r.name ?? null,
      registration_num: r.registrationNum ?? null,
      municipality: r.municipality ?? null,
      district: r.district ?? null,
      nif: r.nif ?? null,
      lat: r.lat ?? null,
      lng: r.lng ?? null,
      status: r.status ?? null,
      raw: sql.json(r.raw as any),
    }));
    await sql`
      INSERT INTO tourism_establishments ${sql(slice)}
      ON CONFLICT (id) DO UPDATE SET
        kind             = EXCLUDED.kind,
        name             = EXCLUDED.name,
        registration_num = EXCLUDED.registration_num,
        municipality     = EXCLUDED.municipality,
        district         = EXCLUDED.district,
        nif              = EXCLUDED.nif,
        lat              = EXCLUDED.lat,
        lng              = EXCLUDED.lng,
        status           = EXCLUDED.status,
        raw              = EXCLUDED.raw,
        ingested_at      = now()`;
    total += slice.length;
  }
  return total;
}

// ── leitura ──────────────────────────────────────────────────────────────────

export async function countTourismEstablishments(): Promise<number> {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM tourism_establishments`;
  return count as number;
}

export interface TourismFilter {
  kind?: string;
  municipality?: string;
  nif?: string;
  q?: string; // pesquisa textual no nome
  limit?: number;
}

export async function listTourismEstablishments(f: TourismFilter = {}) {
  const conds: any[] = [];
  if (f.kind) conds.push(sql`kind = ${f.kind}`);
  if (f.municipality) conds.push(sql`municipality = ${f.municipality}`);
  if (f.nif) conds.push(sql`nif = ${f.nif}`);
  if (f.q) conds.push(sql`name ILIKE ${"%" + f.q + "%"}`);
  let where = sql``;
  if (conds.length) {
    let w = conds[0];
    for (let i = 1; i < conds.length; i++) w = sql`${w} AND ${conds[i]}`;
    where = sql`WHERE ${w}`;
  }
  const limit = Math.min(f.limit ?? 200, 2000);
  return sql`
    SELECT id, kind, name, registration_num, municipality, district, nif, lat, lng, status
    FROM tourism_establishments ${where}
    ORDER BY name NULLS LAST LIMIT ${limit}`;
}
