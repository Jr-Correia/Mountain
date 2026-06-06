import { sql } from "../db/client";

export interface CertifiedEntity {
  id: string;
  nif: string | null;          // 9 dígitos normalizados, ou null
  name: string | null;
  certifier: string | null;    // 'DGERT' por omissão
  areas: string[] | null;      // códigos CNAEF, ex.: ['090','345','862']
  status: string | null;       // 'certificada' | 'revogada' | 'caducada'
  certifiedSince: string | null; // ISO date "YYYY-MM-DD" ou null
  url: string | null;
  raw: Record<string, unknown>;
}

const CHUNK = 1000;

/**
 * Upsert em lotes de 1 000 registos (postgres.js bulk INSERT + ON CONFLICT).
 * Dedupe por id dentro do lote (o último vence) — um bulk INSERT não pode tocar
 * a mesma linha 2×. Idempotente. Devolve o total de linhas enviadas ao Postgres.
 */
export async function upsertCertifiedEntities(
  entities: CertifiedEntity[],
): Promise<number> {
  const byId = new Map<string, CertifiedEntity>();
  for (const e of entities) byId.set(e.id, e);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((e) => ({
      id: e.id,
      nif: e.nif ?? null,
      name: e.name ?? null,
      certifier: e.certifier ?? "DGERT",
      // text[] — postgres.js serializa arrays JS nativamente via sql.array
      areas: e.areas != null ? sql.array(e.areas) : null,
      status: e.status ?? null,
      certified_since: e.certifiedSince ?? null,
      url: e.url ?? null,
      raw: sql.json(e.raw as any),
    }));
    await sql`
      INSERT INTO certified_entities ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        nif             = EXCLUDED.nif,
        name            = EXCLUDED.name,
        certifier       = EXCLUDED.certifier,
        areas           = EXCLUDED.areas,
        status          = EXCLUDED.status,
        certified_since = EXCLUDED.certified_since,
        url             = EXCLUDED.url,
        raw             = EXCLUDED.raw,
        ingested_at     = now()`;
    total += chunk.length;
  }
  return total;
}

/** Contagem total (útil para testes e relatórios). */
export async function countCertifiedEntities(): Promise<number> {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM certified_entities`;
  return count as number;
}

/** Lookup por NIF (join key principal para cruzamento com contratos/grants). */
export async function byNif(nif: string): Promise<CertifiedEntity | null> {
  const [row] = await sql`
    SELECT id, nif, name, certifier, areas, status, certified_since, url, raw
    FROM certified_entities WHERE nif = ${nif} LIMIT 1`;
  return row ? mapRow(row) : null;
}

function mapRow(r: any): CertifiedEntity {
  return {
    id: r.id,
    nif: r.nif ?? null,
    name: r.name ?? null,
    certifier: r.certifier ?? null,
    areas: r.areas ?? null,
    status: r.status ?? null,
    certifiedSince: r.certified_since
      ? new Date(r.certified_since).toISOString().slice(0, 10)
      : null,
    url: r.url ?? null,
    raw: r.raw ?? {},
  };
}
