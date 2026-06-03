import { sql } from "../db/client";

/** Cobertura de contratos por ano (para ver o backfill a encher aos poucos). */
export async function contractCoverage() {
  const rows = await sql`
    SELECT extract(year FROM publication_date)::int AS year, count(*)::int AS count,
      coalesce(sum(value_eur), 0)::float AS total_value
    FROM contracts
    WHERE publication_date IS NOT NULL
    GROUP BY 1 ORDER BY 1`;
  const [tot] = await sql`SELECT count(*)::int AS n, count(*) FILTER (WHERE publication_date IS NULL)::int AS no_date FROM contracts`;
  return { byYear: rows, total: tot.n, withoutDate: tot.no_date };
}

/** Execuções de ingestão recentes (estado, contagens, erros). */
export async function recentRuns(limit = 30) {
  return sql`
    SELECT id, source, started_at, finished_at, records_seen, records_upserted, status, error
    FROM ingestion_runs ORDER BY id DESC LIMIT ${Math.min(limit, 100)}`;
}

export async function entitySummary() {
  const [r] = await sql`
    SELECT count(*)::int AS total,
      count(*) FILTER (WHERE nif IS NOT NULL)::int AS with_nif,
      count(*) FILTER (WHERE as_authority_count > 0)::int AS authorities,
      count(*) FILTER (WHERE as_contractor_count > 0)::int AS contractors
    FROM entities`;
  return r;
}
