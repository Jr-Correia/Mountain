import { sql } from "../db/client";
import { canonicalPairId } from "../analysis/loop-select";
import { surpriseScore } from "../analysis/loop-surprise";

export interface HypothesisPairRow {
  id: string;
  x_id: string;
  y_id: string;
  geo_level: string;
  time_grain: string;
  first_tested_at: string;
  last_tested_at: string;
  n_obs: number | null;
  r_diff: number | null;
  p_value: number | null;
  q_value: number | null;
  correlate_verdict: string | null;
  status: string;
  last_run_id: string | null;
  result: Record<string, unknown> | null;
  surprise?: number;
}

export async function listRecentlyTestedPairIds(ttlDays: number): Promise<Set<string>> {
  const rows = await sql<{ id: string }[]>`
    SELECT id FROM hypothesis_pairs
    WHERE last_tested_at > now() - (${ttlDays}::int || ' days')::interval`;
  return new Set(rows.map((r) => r.id));
}

export async function insertCorrelationRun(opts: {
  runId: string; familySize: number; geoLevel: string; timeGrain: string; alpha: number;
}) {
  await sql`
    INSERT INTO correlation_runs (run_id, family_size, geo_level, time_grain, alpha)
    VALUES (${opts.runId}, ${opts.familySize}, ${opts.geoLevel}, ${opts.timeGrain}, ${opts.alpha})`;
}

export async function finishCorrelationRun(
  runId: string, pairsTested: number, pairsSurvived: number,
) {
  await sql`
    UPDATE correlation_runs
    SET finished_at = now(), pairs_tested = ${pairsTested}, pairs_survived = ${pairsSurvived}
    WHERE run_id = ${runId}`;
}

export async function insertLoopJob(runId: string, status: string, detail?: unknown) {
  const [row] = await sql<{ id: number }[]>`
    INSERT INTO loop_jobs (run_id, status, detail)
    VALUES (${runId}, ${status}, ${detail ? sql.json(detail as any) : null})
    RETURNING id`;
  return row?.id;
}

export async function finishLoopJob(id: number, status: string, detail?: unknown) {
  await sql`
    UPDATE loop_jobs SET status = ${status}, finished_at = now(),
      detail = COALESCE(${detail ? sql.json(detail as any) : null}, detail)
    WHERE id = ${id}`;
}

export async function upsertHypothesisPair(opts: {
  xId: string; yId: string; geoLevel: string; timeGrain: string;
  nObs: number | null; rDiff: number | null; pValue: number; qValue: number;
  correlateVerdict: string; status: string; runId: string;
  result: Record<string, unknown>;
}) {
  const id = canonicalPairId(opts.xId, opts.yId, opts.geoLevel, opts.timeGrain);
  const lo = opts.xId < opts.yId ? opts.xId : opts.yId;
  const hi = opts.xId < opts.yId ? opts.yId : opts.xId;
  await sql`
    INSERT INTO hypothesis_pairs (
      id, x_id, y_id, geo_level, time_grain, n_obs, r_diff, p_value, q_value,
      correlate_verdict, status, last_run_id, result
    ) VALUES (
      ${id}, ${lo}, ${hi}, ${opts.geoLevel}, ${opts.timeGrain},
      ${opts.nObs}, ${opts.rDiff}, ${opts.pValue}, ${opts.qValue},
      ${opts.correlateVerdict}, ${opts.status}, ${opts.runId}, ${sql.json(opts.result as any)}
    )
    ON CONFLICT (id) DO UPDATE SET
      last_tested_at = now(),
      n_obs = EXCLUDED.n_obs,
      r_diff = EXCLUDED.r_diff,
      p_value = EXCLUDED.p_value,
      q_value = EXCLUDED.q_value,
      correlate_verdict = EXCLUDED.correlate_verdict,
      status = EXCLUDED.status,
      last_run_id = EXCLUDED.last_run_id,
      result = EXCLUDED.result`;
}

export async function listDiscoveries(limit = 50): Promise<HypothesisPairRow[]> {
  const rows = await sql<HypothesisPairRow[]>`
    SELECT * FROM hypothesis_pairs
    WHERE status = 'survived'
    ORDER BY q_value ASC NULLS LAST, last_tested_at DESC
    LIMIT ${limit}`;
  return rows.map((r) => ({
    ...r,
    surprise: surpriseScore(
      String((r.result as any)?.xSource ?? ""),
      String((r.result as any)?.ySource ?? ""),
      r.r_diff, r.q_value,
    ),
  })).sort((a, b) => (b.surprise ?? 0) - (a.surprise ?? 0));
}

export async function listLoopRuns(limit = 10) {
  return sql`
    SELECT run_id, started_at, finished_at, family_size, pairs_tested, pairs_survived, alpha
    FROM correlation_runs ORDER BY started_at DESC LIMIT ${limit}`;
}
