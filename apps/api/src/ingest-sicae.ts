// Ingestão de CAE (Classificação de Atividade Económica) por NIF.
// Fonte: www.sicae.pt (Consulta.aspx) — sistema oficial MJ/IRN + Finanças + INE.
// Enriquece entity_cae com cae_principal + cae_secundarios + firma por NIPC.
//
// Sem captcha (ao contrário de company-officers). HTTP only (o site recusa HTTPS).
// Lock: "ingest:sicae" (3600 s) — evita runs paralelas.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestSicae } from "./sources/sicae/connector";

export async function runSicaeIngest(opts: { limit?: number } = {}) {
  const result = await withLock("ingest:sicae", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('sicae') RETURNING id`;
    try {
      const { rows, nifsProcessed, nifsWithResults } = await ingestSicae(opts);
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${nifsProcessed},
            records_upserted = ${rows},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[sicae] ingestion_runs #${run.id}: ` +
        `${nifsProcessed} NIFs processados, ${nifsWithResults} com CAE, ${rows} linhas`,
      );
      return { rows, nifsProcessed, nifsWithResults };
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[sicae] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  const limit = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : 200;
  console.log(`a ingerir CAE por NIF (SICAE) — limit=${limit}…`);
  const res = await runSicaeIngest({ limit });
  console.log("sicae concluído", res);
  await sql.end();
}
