// Ingestão de notices do TED (Tenders Electronic Daily / Suplemento JO UE).
// Procurement público da UE acima dos limiares — compradores/contratos PT que
// complementam o BASE.gov. Lock próprio (não colide com outras ingestões).
// Invalida cache no fim para refletir novos cruzamentos name↔ted_notices.
//
// Uso:
//   bun run ingest:ted                       # PT, sem filtro de data (teto de páginas)
//   TED_SINCE=2026-01-01 bun run ingest:ted  # incremental por publication-date
//   TED_MAX_PAGES=5 bun run ingest:ted       # limita o nº de páginas (smoke test)

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestTed } from "./sources/ted/connector";

export async function runTedIngest() {
  const since = process.env.TED_SINCE || undefined;
  const maxPages = process.env.TED_MAX_PAGES ? Number(process.env.TED_MAX_PAGES) : undefined;

  const result = await withLock("ingest:ted", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('ted') RETURNING id`;
    try {
      const { notices, skipped, pages, total } = await ingestTed({ since, maxPages });
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), records_seen = ${notices + skipped},
            records_upserted = ${notices}, status = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[ted] ingestão_runs #${run.id}: ${notices} notices, ${skipped} skipped, ${pages} páginas (total API=${total})`,
      );
      return { notices, skipped, pages, total };
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[ted] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a ingerir notices do TED (compradores PT)…");
  const res = await runTedIngest();
  console.log("ted concluído", res);
  await sql.end();
}
