// Ingestão de armazenamento mensal nas albufeiras (SNIRH / APAmbiente).
//
// Séries de % de armazenamento por bacia hidrográfica (12 bacias) e mês,
// a partir das "Dados Sintetizados" do SNIRH (página estável tabelageral.php).
// Persiste no backbone genérico indicators/indicator_values (tema "ambiente").
//
// Lock próprio "ingest:snirh" — não colide com a ingestão geral de indicadores.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestSnirh } from "./sources/snirh/connector";

export async function runSnirhIngest() {
  const result = await withLock("ingest:snirh", 1800, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('snirh') RETURNING id`;
    try {
      const { indicators, values } = await ingestSnirh();
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${values},
            records_upserted = ${values},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(`[snirh] ingestion_runs #${run.id}: ${indicators} indicador(es), ${values} valores`);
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
    console.warn("[snirh] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a ingerir armazenamento mensal nas albufeiras (SNIRH / APAmbiente)…");
  const res = await runSnirhIngest();
  console.log("snirh concluído", res);
  await sql.end();
}
