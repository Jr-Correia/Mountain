import { cached, cacheBackend } from "../cache";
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
  };
  byYear: { year: number; count: number; totalValue: number }[];
  sources: SourceHealth[];
  runs: unknown[];
  freshness: { lastIngest: string | null; hours: number | null };
  status: SystemStatus;
  cacheBackend: "redis" | "memory";
}

/** Estado consolidado da plataforma: cobertura, fontes, runs e estado do sistema. */
export async function getCoverage(): Promise<CoverageData> {
  return cached("coverage", 60, async () => {
    const [cov, ent, sources, runs, fresh] = await Promise.all([
      contractCoverage(),
      entitySummary(),
      getSourcesHealth(),
      recentRuns(20),
      sql`SELECT to_char(max(ingested_at), 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS last,
                 extract(epoch FROM (now() - max(ingested_at))) / 3600 AS hours
          FROM contracts`,
    ]);
    const f = (fresh as any[])[0] ?? {};
    const hours = f.hours != null ? Number(f.hours) : null;
    const backend = cacheBackend();
    return {
      totals: {
        contracts: cov.total,
        withoutDate: cov.withoutDate,
        entities: ent.total,
        withNif: ent.with_nif,
        authorities: ent.authorities,
        contractors: ent.contractors,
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
