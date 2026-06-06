// Ingestão do crosswalk município ↔ geocod ↔ distrito ↔ NUTS.
// Activo-chave que liga indicadores INE (geocod) a contratos/eventos (nome).
//
// Lock próprio, ingestion_runs para rasto, invalida cache no fim.
// Padrão idêntico a ingest-indicators.ts.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { buildMuniCrosswalk } from "./sources/crosswalk/connector";

export async function runCrosswalkIngest() {
  const result = await withLock("ingest:crosswalk", 600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('crosswalk') RETURNING id`;
    try {
      const { rows, source } = await buildMuniCrosswalk();
      console.log(`crosswalk: ${rows} municípios (fonte: ${source})`);
      await sql`UPDATE ingestion_runs SET finished_at = now(), records_seen = ${rows},
        records_upserted = ${rows}, status = 'done' WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      return { rows, source };
    } catch (e: any) {
      await sql`UPDATE ingestion_runs SET finished_at = now(), status = 'error',
        error = ${String(e?.message ?? e)} WHERE id = ${run.id}`;
      throw e;
    }
  });
  if (result === null) {
    console.warn("ingestão do crosswalk já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a construir crosswalk município↔geocod↔distrito (GEO API PT + fallback INE)…");
  const res = await runCrosswalkIngest();
  console.log("crosswalk concluído", res);
  await sql.end();
}
