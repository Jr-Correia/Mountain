import { sql } from "../db/client";

/**
 * Linha de titularidade/controlo de um OCS (órgão de comunicação social).
 * Uma linha por (outlet × titular/operador/membro de órgão).
 */
export interface MediaOwnership {
  id: string;
  mediaOutlet: string | null;     // nome do OCS / serviço de programas
  mediaNif: string | null;        // NIF da empresa operadora (9 dígitos) ou null
  ownerName: string | null;       // titular / operador / membro de órgão
  ownerNif: string | null;        // NIF do titular (9 dígitos) ou null
  stakePct: number | null;        // participação qualificada % (≥5%)
  role: string | null;            // 'operador' | 'responsável de programação' | …
  organ: string | null;           // órgão social / direção
  declaredFlowEur: number | null; // fluxo financeiro declarado (€)
  period: string | null;          // período de referência
  url: string | null;
  raw: Record<string, unknown>;
}

const CHUNK = 1000;

/**
 * Upsert em lotes de 1 000 registos.
 * Dedupe por id dentro do lote (um bulk INSERT não pode tocar a mesma linha 2×).
 * Devolve o total de linhas enviadas ao Postgres.
 */
export async function upsertMediaOwnership(rows: MediaOwnership[]): Promise<number> {
  // Dedupe por id dentro do lote
  const byId = new Map<string, MediaOwnership>();
  for (const r of rows) byId.set(r.id, r);
  const batch = [...byId.values()];
  if (batch.length === 0) return 0;

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const values = chunk.map((r) => ({
      id: r.id,
      media_outlet: r.mediaOutlet ?? null,
      media_nif: r.mediaNif ?? null,
      owner_name: r.ownerName ?? null,
      owner_nif: r.ownerNif ?? null,
      stake_pct: r.stakePct ?? null,
      role: r.role ?? null,
      organ: r.organ ?? null,
      declared_flow_eur: r.declaredFlowEur ?? null,
      period: r.period ?? null,
      url: r.url ?? null,
      raw: sql.json(r.raw as any),
    }));
    await sql`
      INSERT INTO media_ownership ${sql(values)}
      ON CONFLICT (id) DO UPDATE SET
        media_outlet      = EXCLUDED.media_outlet,
        media_nif         = EXCLUDED.media_nif,
        owner_name        = EXCLUDED.owner_name,
        owner_nif         = EXCLUDED.owner_nif,
        stake_pct         = EXCLUDED.stake_pct,
        role              = EXCLUDED.role,
        organ             = EXCLUDED.organ,
        declared_flow_eur = EXCLUDED.declared_flow_eur,
        period            = EXCLUDED.period,
        url               = EXCLUDED.url,
        raw               = EXCLUDED.raw,
        ingested_at       = now()`;
    total += chunk.length;
  }
  return total;
}
