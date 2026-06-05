import { sql } from "../db/client";

/**
 * Entidade regulada/supervisionada por um regulador financeiro (default CMVM).
 * Cobre intermediários, sociedades abertas, participações qualificadas, ROC/auditores
 * e — categoria de maior valor — entidades NÃO autorizadas (alertas de fraude).
 */
export interface RegulatedEntity {
  id: string;
  regulator: string;                      // 'CMVM' por defeito
  category: string;                       // intermediario | sociedade-aberta | participacao-qualificada | roc | auditor | nao-autorizado
  entityName: string | null;
  nif: string | null;                     // 9 dígitos normalizados, ou null
  status: string | null;
  detail: Record<string, unknown> | null; // holders / officers / holdings / authority / aliases
  url: string | null;
  raw: Record<string, unknown>;
}

const CHUNK = 1000;

/**
 * Upsert em lotes de 1 000 registos.
 * Dedupe por id dentro do lote (um bulk INSERT não pode tocar a mesma linha 2×).
 * Devolve o total de linhas enviadas ao Postgres.
 */
export async function upsertRegulatedEntities(rows: RegulatedEntity[]): Promise<number> {
  // Dedupe por id dentro do lote
  const byId = new Map<string, RegulatedEntity>();
  for (const r of rows) byId.set(r.id, r);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((r) => ({
      id: r.id,
      regulator: r.regulator ?? "CMVM",
      category: r.category,
      entity_name: r.entityName ?? null,
      nif: r.nif ?? null,
      status: r.status ?? null,
      detail: r.detail != null ? sql.json(r.detail as any) : null,
      url: r.url ?? null,
      raw: sql.json(r.raw as any),
    }));
    await sql`
      INSERT INTO regulated_entities ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        regulator   = EXCLUDED.regulator,
        category    = EXCLUDED.category,
        entity_name = EXCLUDED.entity_name,
        nif         = EXCLUDED.nif,
        status      = EXCLUDED.status,
        detail      = EXCLUDED.detail,
        url         = EXCLUDED.url,
        raw         = EXCLUDED.raw,
        ingested_at = now()`;
    total += chunk.length;
  }
  return total;
}
