// Ingestão de relatórios/auditorias do Tribunal de Contas.
// Faz scraping do tcontas.pt, arquiva o HTML cru e faz upsert em audit_reports.
// Lock próprio (não colide com outros ingest), regista em ingestion_runs.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestTC } from "./sources/tribunal-contas/connector";

export async function runAuditsIngest() {
  const result = await withLock("ingest:audits", 1800, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('tribunal-contas') RETURNING id`;
    const tally = { audits: 0 };
    try {
      const res = await ingestTC();
      tally.audits = res.audits;
      console.log(`Tribunal de Contas: ${tally.audits} relatórios`);

      await sql`UPDATE ingestion_runs SET finished_at = now(),
        records_seen = ${tally.audits}, records_upserted = ${tally.audits},
        status = 'done' WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      return tally;
    } catch (e: any) {
      await sql`UPDATE ingestion_runs SET finished_at = now(), status = 'error',
        error = ${String(e?.message ?? e)} WHERE id = ${run.id}`;
      throw e;
    }
  });
  if (result === null) {
    console.warn("ingestão de auditorias já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a ingerir relatórios do Tribunal de Contas…");
  const res = await runAuditsIngest();
  console.log("auditorias concluídas", res);
  await sql.end();
}
