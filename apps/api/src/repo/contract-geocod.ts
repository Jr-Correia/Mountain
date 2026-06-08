// Backfill e estatísticas de geocod em contratos.
import { sql } from "../db/client";
import { listMuniCrosswalk } from "./muni-crosswalk";
import { geocodForContract } from "../analysis/contract-geocod";

export interface GeocodBackfillResult {
  scanned: number;
  updated: number;
  remaining: number;
}

/** Atualiza geocod em lotes (só WHERE geocod IS NULL). */
export async function backfillContractGeocods(opts: { batchSize?: number; maxBatches?: number } = {}): Promise<GeocodBackfillResult> {
  const batchSize = opts.batchSize ?? 5000;
  const maxBatches = opts.maxBatches ?? Number.POSITIVE_INFINITY;
  const lookup = await listMuniCrosswalk();
  let scanned = 0;
  let updated = 0;
  let batches = 0;

  while (batches < maxBatches) {
    const rows = await sql`
      SELECT id, execution_location, contracting_authority
      FROM contracts WHERE geocod IS NULL
      ORDER BY id LIMIT ${batchSize}`;
    if (rows.length === 0) break;

    const updates: { id: string; geocod: string }[] = [];
    const skipped: string[] = [];
    for (const r of rows) {
      scanned++;
      const geocod = geocodForContract(r.execution_location, r.contracting_authority, lookup);
      if (geocod) updates.push({ id: r.id, geocod });
      else skipped.push(r.id);
    }

    await sql.begin(async (tx) => {
      for (const u of updates) {
        await tx`UPDATE contracts SET geocod = ${u.geocod} WHERE id = ${u.id}`;
      }
      if (skipped.length > 0) {
        await tx`UPDATE contracts SET geocod = '' WHERE id = ANY(${skipped})`;
      }
    });
    updated += updates.length;

    batches++;
    if (rows.length < batchSize) break;
  }

  const [{ n }] = await sql`SELECT count(*)::bigint AS n FROM contracts WHERE geocod IS NULL`;
  return { scanned, updated, remaining: Number(n) };
}

export async function geocodCoverage(): Promise<{ total: number; withGeocod: number; pct: number }> {
  const [row] = await sql`
    SELECT count(*)::bigint AS total,
           count(*) FILTER (WHERE geocod IS NOT NULL AND geocod <> '')::bigint AS with_geocod
    FROM contracts`;
  const total = Number(row.total);
  const withGeocod = Number(row.with_geocod);
  return { total, withGeocod, pct: total === 0 ? 0 : (withGeocod / total) * 100 };
}
