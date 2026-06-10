import { sql } from "../db/client";

export interface IndicatorYearSpan {
  indicatorId: string;
  y0: number | null;
  y1: number | null;
  yearCount: number;
  valueRows: number;
}

/** Recalcula resumo temporal para um ou mais indicadores (pós-upsert). */
export async function refreshIndicatorYearSpans(indicatorIds: string[]): Promise<void> {
  const unique = [...new Set(indicatorIds.filter(Boolean))];
  if (unique.length === 0) return;

  await sql`
    INSERT INTO indicator_year_spans (indicator_id, y0, y1, year_count, value_rows, updated_at)
    SELECT indicator_id,
           min(period_year)::int,
           max(period_year)::int,
           count(DISTINCT period_year)::int,
           count(*)::bigint,
           now()
    FROM indicator_values
    WHERE indicator_id = ANY(${unique}) AND period_year IS NOT NULL
    GROUP BY indicator_id
    ON CONFLICT (indicator_id) DO UPDATE SET
      y0 = EXCLUDED.y0,
      y1 = EXCLUDED.y1,
      year_count = EXCLUDED.year_count,
      value_rows = EXCLUDED.value_rows,
      updated_at = now()`;
}

export async function getIndicatorYearSpan(indicatorId: string): Promise<IndicatorYearSpan | null> {
  const [row] = await sql<{
    indicator_id: string;
    y0: number | null;
    y1: number | null;
    year_count: number;
    value_rows: string;
  }[]>`
    SELECT indicator_id, y0, y1, year_count, value_rows
    FROM indicator_year_spans WHERE indicator_id = ${indicatorId}`;
  if (!row) return null;
  return {
    indicatorId: row.indicator_id,
    y0: row.y0,
    y1: row.y1,
    yearCount: Number(row.year_count),
    valueRows: Number(row.value_rows),
  };
}

export async function getIndicatorYearCount(indicatorId: string): Promise<number> {
  const span = await getIndicatorYearSpan(indicatorId);
  if (span) return span.yearCount;
  const [row] = await sql<{ n: number }[]>`
    SELECT count(DISTINCT period_year)::int AS n
    FROM indicator_values
    WHERE indicator_id = ${indicatorId} AND period_year IS NOT NULL`;
  return row?.n ?? 0;
}

export async function memberYearMetaFromSpans(
  ids: string[],
): Promise<Map<string, { y0: number; y1: number; years: number }>> {
  if (ids.length === 0) return new Map();
  const rows = await sql<{ indicator_id: string; y0: number | null; y1: number | null; year_count: number }[]>`
    SELECT indicator_id, y0, y1, year_count
    FROM indicator_year_spans
    WHERE indicator_id = ANY(${ids}) AND year_count > 0`;
  const out = new Map<string, { y0: number; y1: number; years: number }>();
  for (const r of rows) {
    out.set(r.indicator_id, {
      y0: Number(r.y0),
      y1: Number(r.y1),
      years: Number(r.year_count),
    });
  }
  const missing = ids.filter((id) => !out.has(id));
  if (missing.length === 0) return out;
  const fallback = await sql<{ indicator_id: string; y0: number | null; y1: number | null; years: number }[]>`
    SELECT indicator_id,
           min(period_year) AS y0,
           max(period_year) AS y1,
           count(DISTINCT period_year)::int AS years
    FROM indicator_values
    WHERE indicator_id = ANY(${missing}) AND period_year IS NOT NULL AND value IS NOT NULL
    GROUP BY 1`;
  for (const r of fallback) {
    out.set(r.indicator_id, {
      y0: Number(r.y0),
      y1: Number(r.y1),
      years: Number(r.years),
    });
  }
  return out;
}
