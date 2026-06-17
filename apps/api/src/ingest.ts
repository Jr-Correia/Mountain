import { sql } from "./db/client";
import { fileJsonSource } from "./sources/base-gov/source";
import { parseBaseContract } from "./sources/base-gov/parse";
import { upsertContracts } from "./repo/contracts";
import { cacheInvalidateAll, withLock } from "./cache";
import { mavenRefresh } from "./maven/refresh";
import { warmCache } from "./warm";
import { refreshMatViews } from "./matviews";
import type { Contract } from "./domain/contract";

export interface RecordSource {
  records(): AsyncIterable<any>;
}
export interface IngestOptions {
  sourceName?: string;
  parse?: (raw: any) => Contract;
  /** Não pré-aquecer a cache no fim (usar em backfills multi-ano; aquece-se uma vez no fim). */
  skipWarm?: boolean;
}

export async function runIngest(source: RecordSource, opts: IngestOptions = {}) {
  const sourceName = opts.sourceName ?? "base.gov.pt";
  const parse = opts.parse ?? parseBaseContract;

  // Lock por-tipo: impede que DUAS ingestões de contratos se sobreponham, mas deixa
  // a ingestão de entidades correr em paralelo (chave distinta em ingest-entities.ts).
  const result = await withLock("ingest:contracts", 1800, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES (${sourceName}) RETURNING id`;
    let seen = 0, upserted = 0;
    try {
      let batch: Contract[] = [];
      for await (const raw of source.records()) {
        seen++;
        const c = parse(raw);
        if (!c.id) continue;
        batch.push(c);
        if (batch.length >= 500) { upserted += await upsertContracts(batch); batch = []; }
      }
      if (batch.length) upserted += await upsertContracts(batch);
      await sql`UPDATE ingestion_runs SET finished_at = now(), records_seen = ${seen},
        records_upserted = ${upserted}, status = 'done' WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      // Finaliza (uma vez; nos backfills multi-ano faz-se no fim): recria as
      // tabelas-resumo e pré-aquece a cache — nunca há cold-miss no 1.º pedido.
      if (!opts.skipWarm) {
        await refreshMatViews().catch((e) => console.error("refresh MV falhou:", e?.message ?? e));
        await warmCache().catch((e) => console.error("warm falhou:", e?.message ?? e));
      }
      mavenRefresh(sourceName);
      return { seen, upserted };
    } catch (e: any) {
      await sql`UPDATE ingestion_runs SET finished_at = now(), status = 'error',
        error = ${String(e?.message ?? e)} WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  const path = process.argv[2] ?? "./apps/api/data/base-export.json";
  console.log("a ingerir de", path);
  const res = await runIngest(fileJsonSource(path));
  console.log("ingestão concluída", res);
  await sql.end();
}
