import { cached, cacheBackend, ANALYSIS_TTL } from "../cache";
import { sql } from "../db/client";
import { contractCoverage, recentRuns, entitySummary } from "../repo/ingestion";
import { getSourcesHealth, type SourceHealth } from "./overview";
import { deriveSystemStatus, type SystemStatus } from "./coverage-status";

export interface CoverageData {
  totals: {
    contracts: number;
    withoutDate: number;
    entities: number;
    withNif: number;
    authorities: number;
    contractors: number;
    indicators: number;
    indicatorValueRows: number;
    indicatorsMultiYear: number;
  };
  byYear: { year: number; count: number; totalValue: number }[];
  sources: SourceHealth[];
  runs: unknown[];
  freshness: { lastIngest: string | null; hours: number | null };
  status: SystemStatus;
  cacheBackend: "redis" | "memory";
}

async function indicatorPlatformTotals(): Promise<{
  indicators: number; value_rows: string; multi_year: number;
}> {
  try {
    const [row] = await sql<{ indicators: number; value_rows: string; multi_year: number }[]>`
      SELECT
        (SELECT count(*)::int FROM indicators) AS indicators,
        (SELECT coalesce(sum(value_rows), 0)::bigint FROM indicator_year_spans) AS value_rows,
        (SELECT count(*)::int FROM indicator_year_spans WHERE year_count > 1) AS multi_year`;
    return row ?? { indicators: 0, value_rows: "0", multi_year: 0 };
  } catch {
    const [row] = await sql<{ indicators: number }[]>`
      SELECT count(*)::int AS indicators FROM indicators`;
    return { indicators: row?.indicators ?? 0, value_rows: "0", multi_year: 0 };
  }
}

/** Estado consolidado da plataforma: cobertura, fontes, runs e estado do sistema. */
export async function getCoverage(): Promise<CoverageData> {
  return cached("coverage", 60, async () => {
    const [cov, ent, sources, runs, fresh, ind] = await Promise.all([
      contractCoverage(),
      entitySummary(),
      getSourcesHealth(),
      recentRuns(20),
      sql`SELECT to_char(max(ingested_at), 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS last,
                 extract(epoch FROM (now() - max(ingested_at))) / 3600 AS hours
          FROM contracts`,
      indicatorPlatformTotals(),
    ]);
    const f = (fresh as any[])[0] ?? {};
    const hours = f.hours != null ? Number(f.hours) : null;
    const backend = cacheBackend();
    const indRow = ind;
    return {
      totals: {
        contracts: cov.total,
        withoutDate: cov.withoutDate,
        entities: ent.total,
        withNif: ent.with_nif,
        authorities: ent.authorities,
        contractors: ent.contractors,
        indicators: indRow?.indicators ?? 0,
        indicatorValueRows: Number(indRow?.value_rows ?? 0),
        indicatorsMultiYear: indRow?.multi_year ?? 0,
      },
      byYear: (cov.byYear as any[]).map((r) => ({ year: r.year, count: r.count, totalValue: r.total_value })),
      sources,
      runs: runs as unknown[],
      freshness: { lastIngest: f.last ?? null, hours },
      status: deriveSystemStatus({ dbOk: true, cacheBackend: backend, freshnessHours: hours }),
      cacheBackend: backend,
    };
  });
}

export interface DistrictCoverage {
  district: string;
  count: number;
  spending: number;
  ajusteShare: number; // 0..1 — quota de valor por ajuste direto (sinal de risco)
}

/** Normaliza o distrito (2º campo de execution_location) para as chaves dos centróides. */
function normDistrict(raw: string): string | null {
  const d = raw.replace(/\r/g, "").trim();
  if (!d) return null;
  if (/madeira/i.test(d)) return "Madeira";
  if (/a[çc]ores/i.test(d)) return "Açores";
  if (/^bragan[çc]a$/i.test(d)) return "Bragança";
  return d; // os restantes já coincidem com DISTRICT_CENTROIDS
}

/**
 * Cobertura geográfica real, derivada de execution_location ("Portugal, <Distrito>, <Município>").
 * Caro (scan de ~2M linhas), por isso é cacheado com ANALYSIS_TTL e invalidado em cada ingestão.
 */
export async function getCoverageMap(): Promise<{ byDistrict: DistrictCoverage[] }> {
  return cached("coverage:map", ANALYSIS_TTL, async () => {
    const rows = (await sql`
      SELECT btrim(split_part(execution_location, ',', 2)) AS distrito,
             count(*)::int AS count,
             coalesce(sum(value_eur), 0)::float AS spending,
             coalesce(sum(value_eur) FILTER (WHERE procedure_type ILIKE '%ajuste%'), 0)::float AS ajuste_value
      FROM contracts
      WHERE execution_location LIKE 'Portugal,%'
      GROUP BY 1`) as any[];

    const acc = new Map<string, { count: number; spending: number; ajuste: number }>();
    for (const r of rows) {
      const key = normDistrict(r.distrito);
      if (!key) continue;
      const cur = acc.get(key) ?? { count: 0, spending: 0, ajuste: 0 };
      cur.count += r.count;
      cur.spending += r.spending;
      cur.ajuste += r.ajuste_value;
      acc.set(key, cur);
    }
    const byDistrict: DistrictCoverage[] = [...acc.entries()]
      .map(([district, v]) => ({ district, count: v.count, spending: v.spending, ajusteShare: v.spending > 0 ? v.ajuste / v.spending : 0 }))
      .sort((a, b) => b.spending - a.spending);
    return { byDistrict };
  });
}
