import { sql } from "./db/client";
import { dadosGovEntitiesSource, parseDadosGovEntity } from "./sources/dados-gov/entities";
import { upsertEntities } from "./repo/entities";
import { cacheInvalidateAll, withLock } from "./cache";
import { mavenRefresh } from "./maven/refresh";
import type { Entity } from "./domain/entity";

export async function runEntityIngest(source = dadosGovEntitiesSource()) {
  // Lock por-tipo (chave distinta da ingestão de contratos): só serializa entidades↔entidades.
  const result = await withLock("ingest:entities", 1800, async () => {
    const sourceName = "dados.gov.pt/portal-base/entidades";
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES (${sourceName}) RETURNING id`;
    let seen = 0, upserted = 0;
    try {
      let batch: Entity[] = [];
      for await (const raw of source.records()) {
        seen++;
        const e = parseDadosGovEntity(raw);
        if (!e.id || !e.name) continue;
        batch.push(e);
        if (batch.length >= 500) { upserted += await upsertEntities(batch); batch = []; }
      }
      if (batch.length) upserted += await upsertEntities(batch);
      await sql`UPDATE ingestion_runs SET finished_at = now(), records_seen = ${seen},
        records_upserted = ${upserted}, status = 'done' WHERE id = ${run.id}`;
      await cacheInvalidateAll();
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
  console.log("a ingerir entidades de dados.gov.pt (Portal BASE / IMPIC)…");
  const res = await runEntityIngest();
  console.log("ingestão de entidades concluída", res);
  const { warmCache } = await import("./warm");
  await warmCache().catch((e) => console.error("warm falhou:", e?.message ?? e));
  await sql.end();
}
