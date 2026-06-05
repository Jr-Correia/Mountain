// Ingestão de snapshots do Arquivo.pt (arquivo web português).
// Recupera páginas ELIMINADAS/ALTERADAS sobre uma lista curada de queries
// anti-corrupção (adjudicações, ajustes diretos, concursos, grandes entidades).
//
// ⚠️ LIMITES DE TAXA ESTRITOS: o conector já aplica delay generoso entre pedidos
// (1500ms) e maxItems pequeno. NÃO correr em loop apertado.
//
// Uso:
//   bun run ingest:arquivo
//   # com override (env):
//   ARQUIVO_FROM=20100101 ARQUIVO_MAX_ITEMS=25 ARQUIVO_DELAY_MS=2000 bun run ingest:arquivo

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestArquivo, CURATED_QUERIES } from "./sources/arquivo-pt/connector";

export async function runArquivoIngest() {
  const result = await withLock("ingest:arquivo", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('arquivo-pt') RETURNING id`;
    try {
      const from = process.env["ARQUIVO_FROM"] ?? undefined;
      const maxItems = process.env["ARQUIVO_MAX_ITEMS"]
        ? parseInt(process.env["ARQUIVO_MAX_ITEMS"], 10)
        : undefined;
      const delayMs = process.env["ARQUIVO_DELAY_MS"]
        ? parseInt(process.env["ARQUIVO_DELAY_MS"], 10)
        : undefined;

      const res = await ingestArquivo(CURATED_QUERIES, { from, maxItems, delayMs });

      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(),
            records_seen = ${res.itemsSeen},
            records_upserted = ${res.snapshots},
            status = 'done'
        WHERE id = ${run.id}`;

      await cacheInvalidateAll();
      console.log(
        `[ingest:arquivo] concluído — ${res.snapshots} snapshots de ${res.queries} queries ` +
        `(${res.failedQueries.length} falhas)`,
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
    console.warn("[ingest:arquivo] outra ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("[ingest:arquivo] a iniciar ingestão do Arquivo.pt…");
  const res = await runArquivoIngest();
  console.log("[ingest:arquivo] resultado:", res);
  await sql.end();
}
