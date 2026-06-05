import { sql } from "../db/client";

// ── domínio ───────────────────────────────────────────────────────────────────

export interface EntityCae {
  nif: string;                    // NIPC/NIF (9 dígitos) — chave primária
  caePrincipal: string | null;    // código CAE principal (5 dígitos), ex.: "70100"
  caeSecundarios: string[];       // códigos CAE secundários (5 dígitos cada)
  firma: string | null;           // denominação social tal como consta no SICAE
  raw: Record<string, unknown>;
}

// ── escrita ───────────────────────────────────────────────────────────────────

const CHUNK = 1000;

/**
 * Upsert em lotes de até 1000 registos.
 * Dedupe por nif dentro do lote (o último vence).
 * Devolve o total de linhas enviadas ao Postgres (após deduplicação).
 */
export async function upsertEntityCae(rows: EntityCae[]): Promise<number> {
  if (rows.length === 0) return 0;

  // Dedupe por nif dentro do lote (o último vence, como nos outros repos)
  const byNif = new Map<string, EntityCae>();
  for (const r of rows) byNif.set(r.nif, r);
  const batch = [...byNif.values()];

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((r) => ({
      nif:             r.nif,
      cae_principal:   r.caePrincipal ?? null,
      cae_secundarios: r.caeSecundarios ?? [],
      firma:           r.firma ?? null,
      raw:             sql.json(r.raw as any),
    }));

    await sql`
      INSERT INTO entity_cae ${sql(values)}
      ON CONFLICT (nif) DO UPDATE SET
        cae_principal   = EXCLUDED.cae_principal,
        cae_secundarios = EXCLUDED.cae_secundarios,
        firma           = EXCLUDED.firma,
        raw             = EXCLUDED.raw,
        ingested_at     = now()`;
    total += chunk.length;
  }
  return total;
}

// ── leitura ───────────────────────────────────────────────────────────────────

export async function getEntityCae(nif: string): Promise<EntityCae | null> {
  const [row] = await sql`
    SELECT nif, cae_principal, cae_secundarios, firma, raw
    FROM entity_cae WHERE nif = ${nif}`;
  if (!row) return null;
  return {
    nif: row.nif,
    caePrincipal: row.cae_principal ?? null,
    caeSecundarios: (row.cae_secundarios as string[]) ?? [],
    firma: row.firma ?? null,
    raw: row.raw ?? {},
  };
}

export async function countEntityCae(): Promise<number> {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM entity_cae`;
  return count as number;
}
