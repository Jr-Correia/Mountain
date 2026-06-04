import { sql } from "../db/client";

export interface EuGrant {
  id: string;
  programme: string | null;
  fund: string | null;
  beneficiaryName: string | null;
  beneficiaryNif: string | null;  // 9 dígitos normalizados, ou null
  operationTitle: string | null;
  approvedAmount: number | null;
  paidAmount: number | null;
  municipality: string | null;
  region: string | null;
  startDate: string | null;   // ISO date "YYYY-MM-DD"
  endDate: string | null;     // ISO date "YYYY-MM-DD"
  status: string | null;
  url: string | null;
  raw: Record<string, unknown>;
}

const CHUNK = 1000;

/**
 * Upsert em lotes de 1 000 registos.
 * Dedupe por id dentro do lote (um bulk INSERT não pode tocar a mesma linha 2×).
 * Devolve o total de linhas enviadas ao Postgres.
 */
export async function upsertEuGrants(grants: EuGrant[]): Promise<number> {
  // Dedupe por id dentro do lote
  const byId = new Map<string, EuGrant>();
  for (const g of grants) byId.set(g.id, g);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((g) => ({
      id: g.id,
      programme: g.programme ?? null,
      fund: g.fund ?? null,
      beneficiary_name: g.beneficiaryName ?? null,
      beneficiary_nif: g.beneficiaryNif ?? null,
      operation_title: g.operationTitle ?? null,
      approved_amount: g.approvedAmount ?? null,
      paid_amount: g.paidAmount ?? null,
      municipality: g.municipality ?? null,
      region: g.region ?? null,
      start_date: g.startDate ?? null,
      end_date: g.endDate ?? null,
      status: g.status ?? null,
      url: g.url ?? null,
      raw: sql.json(g.raw as any),
    }));
    await sql`
      INSERT INTO eu_grants ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        programme        = EXCLUDED.programme,
        fund             = EXCLUDED.fund,
        beneficiary_name = EXCLUDED.beneficiary_name,
        beneficiary_nif  = EXCLUDED.beneficiary_nif,
        operation_title  = EXCLUDED.operation_title,
        approved_amount  = EXCLUDED.approved_amount,
        paid_amount      = EXCLUDED.paid_amount,
        municipality     = EXCLUDED.municipality,
        region           = EXCLUDED.region,
        start_date       = EXCLUDED.start_date,
        end_date         = EXCLUDED.end_date,
        status           = EXCLUDED.status,
        url              = EXCLUDED.url,
        raw              = EXCLUDED.raw,
        ingested_at      = now()`;
    total += chunk.length;
  }
  return total;
}
