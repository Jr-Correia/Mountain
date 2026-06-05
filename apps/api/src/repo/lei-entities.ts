import { sql } from "../db/client";

export interface LeiEntity {
  id: string;                          // = lei (20 chars), PK
  lei: string;                         // Legal Entity Identifier
  legalName: string | null;            // razão social
  country: string | null;             // ISO2 (PT)
  legalForm: string | null;           // código ELF (USOG, VF4C, ...)
  status: string | null;              // ACTIVE | INACTIVE
  registrationAuthority: string | null; // RA code GLEIF (RA000487 = IRN/RNPC PT)
  registrationId: string | null;      // registeredAs (em PT = NIPC/NIF)
  raw: Record<string, unknown>;
}

const CHUNK = 500;

/**
 * Upsert em lotes (ON CONFLICT (id) DO UPDATE).
 * Dedupe por id dentro do lote (um bulk INSERT não pode tocar a mesma linha 2×).
 * Devolve o total de linhas enviadas ao Postgres.
 */
export async function upsertLeiEntities(rows: LeiEntity[]): Promise<number> {
  // Dedupe por id dentro do lote (último vence)
  const byId = new Map<string, LeiEntity>();
  for (const r of rows) byId.set(r.id, r);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((r) => ({
      id: r.id,
      lei: r.lei,
      legal_name: r.legalName ?? null,
      country: r.country ?? null,
      legal_form: r.legalForm ?? null,
      status: r.status ?? null,
      registration_authority: r.registrationAuthority ?? null,
      registration_id: r.registrationId ?? null,
      raw: sql.json(r.raw as any),
    }));
    await sql`
      INSERT INTO lei_entities ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        lei                    = EXCLUDED.lei,
        legal_name             = EXCLUDED.legal_name,
        country                = EXCLUDED.country,
        legal_form             = EXCLUDED.legal_form,
        status                 = EXCLUDED.status,
        registration_authority = EXCLUDED.registration_authority,
        registration_id        = EXCLUDED.registration_id,
        raw                    = EXCLUDED.raw,
        ingested_at            = now()`;
    total += chunk.length;
  }
  return total;
}
