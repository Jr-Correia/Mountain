// Ingestão de qualidade do ar (OpenAQ v3) para Portugal.
//
// Séries DIÁRIAS de poluentes (PM2.5, PM10, NO2, O3, …) por estação/data, a partir
// do OpenAQ API v3 (/v3/locations?iso=PT + /v3/sensors/{id}/days). Persiste no
// backbone genérico indicators/indicator_values (tema "ambiente"), 1 indicador por
// parâmetro. Lê a chave de OPENAQ_KEY/OPENAQ_API_KEY (a v3 exige X-API-Key); sem
// chave, regista um run "skipped" e termina sem erro.
//
// Lock próprio "ingest:openaq" — não colide com outras ingestões.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestOpenAq } from "./sources/openaq/connector";

export async function runOpenAqIngest() {
  const result = await withLock("ingest:openaq", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('openaq') RETURNING id`;
    try {
      const res = await ingestOpenAq();
      if (!res.ok) {
        // Chave em falta: marca como done (não é erro do pipeline) e sai limpo.
        await sql`
          UPDATE ingestion_runs
          SET finished_at = now(), records_seen = 0, records_upserted = 0,
              status = 'done', error = ${res.reason ?? "skipped"}
          WHERE id = ${run.id}`;
        console.warn(`[openaq] ingestion_runs #${run.id}: ignorado (${res.reason})`);
        return res;
      }
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${res.values},
            records_upserted = ${res.values},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[openaq] ingestion_runs #${run.id}: ${res.indicators} indicador(es), ${res.values} valores, ${res.stations} estações`,
      );
      return res;
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[openaq] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a ingerir qualidade do ar (OpenAQ v3) para Portugal…");
  const res = await runOpenAqIngest();
  console.log("openaq concluído", res);
  await sql.end();
}
