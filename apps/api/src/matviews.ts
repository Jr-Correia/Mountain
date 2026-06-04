import { sql } from "./db/client";

/** Recria as materialized views. Chamado na ingestão (após upsert dos contratos). */
export async function refreshMatViews(): Promise<void> {
  await sql`REFRESH MATERIALIZED VIEW mv_pair_totals`;
  await sql`REFRESH MATERIALIZED VIEW mv_authority_totals`;
  await sql`REFRESH MATERIALIZED VIEW mv_authority_cpv`;
  await sql`REFRESH MATERIALIZED VIEW mv_geo_contractor`;
  await sql`REFRESH MATERIALIZED VIEW mv_geo_risk`;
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
