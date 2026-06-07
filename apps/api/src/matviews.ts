import { sql } from "./db/client";

/** Recria as materialized views. Chamado na ingestão (após upsert dos contratos). */
export async function refreshMatViews(): Promise<void> {
  await sql`REFRESH MATERIALIZED VIEW mv_pair_totals`;
  await sql`REFRESH MATERIALIZED VIEW mv_authority_totals`;
  await sql`REFRESH MATERIALIZED VIEW mv_authority_cpv`;
  await sql`REFRESH MATERIALIZED VIEW mv_geo_contractor`;
  await sql`REFRESH MATERIALIZED VIEW mv_geo_risk`;
  await sql`REFRESH MATERIALIZED VIEW mv_series_contracts`;
  await sql`REFRESH MATERIALIZED VIEW mv_series_contracts_muni`;
}

/**
 * Recria as MVs de leads de cruzamento (GLEIF/OpenSanctions/TED ↔ entidades).
 * Pesado (joins trgm a 208k entidades) — corre APENAS na ingestão dessas fontes
 * ou via `bun run apps/api/src/refresh-leads.ts`, nunca num request.
 *
 * O threshold trgm é fixado com SET LOCAL (transação-scoped → não vaza para o
 * pool) por velocidade; a precisão já é garantida pelo filtro similarity() nas
 * próprias MVs. mv_lead_lei é um join exato (NIF) e não precisa de threshold.
 */
export async function refreshLeadMatViews(): Promise<void> {
  // Junções EXATAS por NIF (rápidas, sem threshold).
  await sql`REFRESH MATERIALIZED VIEW mv_lead_lei`;
  await sql`REFRESH MATERIALIZED VIEW mv_lead_subsidio`;
  await sql`REFRESH MATERIALIZED VIEW mv_lead_certificada`;

  // Junções por NOME (pg_trgm) — threshold fixado por SET LOCAL (transação-scoped).
  await sql.begin(async (tx) => {
    await tx`SET LOCAL pg_trgm.similarity_threshold = 0.82`;
    await tx`REFRESH MATERIALIZED VIEW mv_lead_sanction`;
  });
  await sql.begin(async (tx) => {
    await tx`SET LOCAL pg_trgm.similarity_threshold = 0.85`;
    await tx`REFRESH MATERIALIZED VIEW mv_lead_ted`;
  });
  await sql.begin(async (tx) => {
    await tx`SET LOCAL pg_trgm.similarity_threshold = 0.9`;
    await tx`REFRESH MATERIALIZED VIEW mv_lead_media`;
    await tx`REFRESH MATERIALIZED VIEW mv_lead_interesses`;
    await tx`REFRESH MATERIALIZED VIEW mv_lead_eleito`;
  });
}

/**
 * Garante MVs frescas SEM custo em produção. Usa a estimativa do planeador
 * (pg_class.reltuples, instantânea) para distinguir testes (poucos contratos →
 * refresca on-the-fly) de produção (milhões → a MV já foi refrescada na ingestão,
 * nunca aqui, que seria caríssimo).
 */
export async function ensureMatViewsFresh(): Promise<void> {
  const [{ n }] = await sql`SELECT reltuples::bigint AS n FROM pg_class WHERE relname = 'contracts'`;
  if (Number(n) < 2000) await refreshMatViews();
}
