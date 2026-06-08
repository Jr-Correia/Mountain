import { sql } from "../db/client";

export interface IndicatorTarget {
  indicatorId: string;
  regionCode: string;
  periodYear: number;
  targetValue: number;
  targetKind: "oficial_PRR" | "UE_headline" | "SDG" | "programa_governo";
  sourceUrl: string;
  raw: Record<string, unknown>;
}

export async function upsertIndicatorTarget(t: IndicatorTarget): Promise<void> {
  await sql`
    INSERT INTO indicator_targets (
      indicator_id, region_code, period_year, target_value, target_kind, source_url, raw
    ) VALUES (
      ${t.indicatorId}, ${t.regionCode}, ${t.periodYear}, ${t.targetValue},
      ${t.targetKind}, ${t.sourceUrl}, ${sql.json(t.raw as any)}
    )
    ON CONFLICT (indicator_id, region_code, period_year, target_kind) DO UPDATE SET
      target_value = EXCLUDED.target_value,
      source_url = EXCLUDED.source_url,
      raw = EXCLUDED.raw,
      ingested_at = now()`;
}

export async function getTargetsForIndicators(
  indicatorIds: string[],
  regionCode = "PT",
): Promise<Map<string, IndicatorTarget>> {
  if (indicatorIds.length === 0) return new Map();
  const ids = indicatorIds.map((id) => id.replace(/^ind:/, ""));
  const rows = await sql<IndicatorTarget[]>`
    SELECT indicator_id AS "indicatorId", region_code AS "regionCode",
           period_year AS "periodYear", target_value AS "targetValue",
           target_kind AS "targetKind", source_url AS "sourceUrl", raw
    FROM indicator_targets
    WHERE region_code = ${regionCode}
      AND indicator_id IN ${sql(ids)}`;
  const out = new Map<string, IndicatorTarget>();
  for (const r of rows) out.set(`ind:${r.indicatorId}`, r);
  for (const r of rows) out.set(r.indicatorId, r);
  return out;
}

export async function countIndicatorTargets(): Promise<number> {
  const [row] = await sql<[{ n: number }]>`SELECT count(*)::int AS n FROM indicator_targets`;
  return row?.n ?? 0;
}
