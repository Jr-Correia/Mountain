// Ingestão de "Crimes registados pelas autoridades policiais por município"
// (SIEJ / DGPJ — Estatísticas da Justiça, via dados.gov.pt).
//
// ÚNICA série de criminalidade com granularidade de MUNICÍPIO em dado aberto
// (1993–2014, 22 anos). Persiste no backbone genérico indicators/indicator_values.
//
// Lock próprio "ingest:siej" — não colide com a ingestão geral de indicadores.
// Também é incluído em ingest-indicators.ts (corre com INE/Eurostat/…); este
// script permite correr SÓ o SIEJ.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestSiej } from "./sources/siej/connector";

export async function runSiejIngest() {
  const result = await withLock("ingest:siej", 1800, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('siej') RETURNING id`;
    try {
      const { indicators, values } = await ingestSiej();
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${values},
            records_upserted = ${values},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(`[siej] ingestion_runs #${run.id}: ${indicators} indicador(es), ${values} valores`);
      return { indicators, values };
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[siej] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a ingerir crimes registados por município (SIEJ / DGPJ)…");
  const res = await runSiejIngest();
  console.log("siej concluído", res);
  await sql.end();
}
