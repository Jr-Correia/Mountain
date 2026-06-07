import { sql } from "./db/client";
import { withLock } from "./cache";
import { refreshMatViews } from "./matviews";
import { backfillContractGeocods, geocodCoverage } from "./repo/contract-geocod";
import { invalidateGeocodLookup } from "./repo/contracts";

/** Backfill geocod em contratos existentes + refresh MVs município. */
export async function runGeocodBackfill(opts: { batchSize?: number; maxBatches?: number } = {}) {
  invalidateGeocodLookup();
  const result = await backfillContractGeocods(opts);
  await refreshMatViews();
  const cov = await geocodCoverage();
  return { ...result, coverage: cov };
}

if (import.meta.main) {
  const batchSize = Number(process.env.GEOCOD_BATCH ?? 5000);
  const maxBatches = process.env.GEOCOD_MAX_BATCHES ? Number(process.env.GEOCOD_MAX_BATCHES) : undefined;
  await withLock("backfill:geocod", 7200, async () => {
    console.log("a backfill geocod dos contratos…");
    const res = await runGeocodBackfill({ batchSize, maxBatches });
    console.log("geocod backfill concluído", res);
  });
  await sql.end();
}
