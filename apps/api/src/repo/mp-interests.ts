import { sql } from "../db/client";

// ── domínio ───────────────────────────────────────────────────────────────────

export interface MpInterest {
  id: string;
  deputyName: string | null;
  legislatura: string | null;
  category: string | null;     // 'cargo' | 'participacao-social' | 'atividade' | 'apoio' | 'outro'
  description: string | null;
  entityName: string | null;
  entityNif: string | null;
  role: string | null;
  period: string | null;
  url: string | null;
  raw: Record<string, unknown>;
}

// ── escrita ───────────────────────────────────────────────────────────────────

const CHUNK = 1000;

/**
 * Upsert em lotes (postgres.js bulk INSERT + ON CONFLICT).
 * Dedupe por id dentro do lote (o último vence) — um bulk INSERT não pode tocar
 * a mesma linha 2×. Idempotente. Devolve o total de linhas enviadas ao Postgres.
 */
export async function upsertMpInterests(interests: MpInterest[]): Promise<number> {
  const byId = new Map<string, MpInterest>();
  for (const i of interests) byId.set(i.id, i);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((it) => ({
      id: it.id,
      deputy_name: it.deputyName ?? null,
      legislatura: it.legislatura ?? null,
      category: it.category ?? null,
      description: it.description ?? null,
      entity_name: it.entityName ?? null,
      entity_nif: it.entityNif ?? null,
      role: it.role ?? null,
      period: it.period ?? null,
      url: it.url ?? null,
      raw: sql.json(it.raw as any),
    }));
    await sql`
      INSERT INTO mp_interests ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        deputy_name = EXCLUDED.deputy_name,
        legislatura = EXCLUDED.legislatura,
        category    = EXCLUDED.category,
        description = EXCLUDED.description,
        entity_name = EXCLUDED.entity_name,
        entity_nif  = EXCLUDED.entity_nif,
        role        = EXCLUDED.role,
        period      = EXCLUDED.period,
        url         = EXCLUDED.url,
        raw         = EXCLUDED.raw,
        ingested_at = now()`;
    total += chunk.length;
  }
  return total;
}

// ── leitura ───────────────────────────────────────────────────────────────────

export async function countMpInterests(): Promise<number> {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM mp_interests`;
  return count as number;
}

/** Interesses de um Deputado (por nome exato, case-insensitive). */
export async function byDeputy(deputyName: string): Promise<MpInterest[]> {
  const rows = await sql`
    SELECT id, deputy_name, legislatura, category, description,
           entity_name, entity_nif, role, period, url, raw
    FROM mp_interests
    WHERE lower(deputy_name) = lower(${deputyName})
    ORDER BY category, description`;
  return rows.map(mapRow);
}

/** Interesses associados a uma entidade (fuzzy por nome). Join de conflito. */
export async function byEntityName(entityName: string): Promise<MpInterest[]> {
  const rows = await sql`
    SELECT id, deputy_name, legislatura, category, description,
           entity_name, entity_nif, role, period, url, raw
    FROM mp_interests
    WHERE entity_name ILIKE ${"%" + entityName + "%"}
    ORDER BY deputy_name, category`;
  return rows.map(mapRow);
}

function mapRow(r: any): MpInterest {
  return {
    id: r.id,
    deputyName: r.deputy_name ?? null,
    legislatura: r.legislatura ?? null,
    category: r.category ?? null,
    description: r.description ?? null,
    entityName: r.entity_name ?? null,
    entityNif: r.entity_nif ?? null,
    role: r.role ?? null,
    period: r.period ?? null,
    url: r.url ?? null,
    raw: r.raw ?? {},
  };
}
