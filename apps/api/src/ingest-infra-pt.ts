// Ingestão da rede da Infraestruturas de Portugal (IP, S.A.) — dados.gov.pt.
//
// Ingere o dataset TABULAR "Estações e Apeadeiros" (XLSX, 571 nós ferroviários)
// para infra_network, e ARQUIVA (sem parsing de geometria) os shapefiles .zip da
// rede rodoviária, rede ferroviária e ecopistas em source_files.
//
// Lock próprio "ingest:infra-pt". Tolerante a falhas individuais de cada dataset.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestInfraPt } from "./sources/infra-pt/connector";

export async function runInfraPtIngest() {
  const result = await withLock("ingest:infra-pt", 1800, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('infra-pt') RETURNING id`;
    try {
      const { upserted, shapefilesArchived, failed } = await ingestInfraPt();
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${upserted},
            records_upserted = ${upserted},
            status           = ${failed.length > 0 ? "partial" : "done"}
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[infra-pt] ingestion_runs #${run.id}: ${upserted} nós, ${shapefilesArchived} shapefiles arquivados, ${failed.length} falhas`,
      );
      return { upserted, shapefilesArchived, failed };
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[infra-pt] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a ingerir rede da Infraestruturas de Portugal (estações/apeadeiros + shapefiles)…");
  const res = await runInfraPtIngest();
  console.log("infra-pt concluído", res);
  await sql.end();
}
