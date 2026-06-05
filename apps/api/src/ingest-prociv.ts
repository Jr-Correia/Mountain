// Ingestão de ocorrências PROCIV / ANEPC (Autoridade Nacional de Emergência e
// Proteção Civil) → tabela `events`.
//
// Fonte: feed público de ocorrências do SADO/ANEPC (via api.fogos.pt). Captura a
// taxonomia completa: incêndios, acidentes rodoviários, buscas e resgates,
// inundações, riscos tecnológicos (gás/químicos) e operações. Arquiva o JSON
// cru (source_files + data/raw) e faz upsert idempotente na tabela `events`.
//
// Lock: "ingest:prociv" (1800 s). Registo em ingestion_runs.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestProciv } from "./sources/prociv/connector";

export async function runProcivIngest() {
  const result = await withLock("ingest:prociv", 1800, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('prociv') RETURNING id`;
    try {
      const r = await ingestProciv();
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${r.occurrences},
            records_upserted = ${r.rows},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[prociv] ingestion_runs #${run.id}: ${r.endpoints} endpoints, ` +
        `${r.filesArchived} snapshots, ${r.occurrences} ocorrências, ${r.rows} upsertadas`,
      );
      return r;
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[prociv] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a ingerir ocorrências PROCIV/ANEPC (Proteção Civil)…");
  const res = await runProcivIngest();
  console.log("prociv concluído", res);
  await sql.end();
}
