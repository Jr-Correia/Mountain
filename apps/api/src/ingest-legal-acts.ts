// Ingestão de atos do Diário da República (dre.tretas.org dump).
// Foco: nomeações, exonerações, despachos, concursos (Série I e II).
//
// Uso operacional (depois de descarregar e descomprimir o dump):
//   bun run ingest:legal-acts
//   # ou com caminho local:
//   DRE_DUMP_PATH=data/raw/dre/2024-12-25-DRE-metadata.json bun run ingest:legal-acts

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestDre } from "./sources/dre/connector";

export async function runLegalActsIngest() {
  const result = await withLock("ingest:legal-acts", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('legal-acts') RETURNING id`;

    try {
      const dumpPath = process.env["DRE_DUMP_PATH"] ?? undefined;
      const sinceYearEnv = process.env["DRE_SINCE_YEAR"];
      const sinceYear = sinceYearEnv ? parseInt(sinceYearEnv, 10) : undefined;

      const { acts } = await ingestDre({ dumpPath, sinceYear });

      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(),
            records_seen = ${acts},
            records_upserted = ${acts},
            status = 'done'
        WHERE id = ${run.id}`;

      await cacheInvalidateAll();
      console.log(`[ingest:legal-acts] concluído — ${acts} atos upserted`);
      return { acts };
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(),
            status = 'error',
            error = ${msg}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[ingest:legal-acts] outra ingestão já a decorrer — ignorada");
    return null;
  }

  return result;
}

if (import.meta.main) {
  console.log("[ingest:legal-acts] a iniciar ingestão de atos legais DRE…");
  const res = await runLegalActsIngest();
  console.log("[ingest:legal-acts] resultado:", res);
  await sql.end();
}
