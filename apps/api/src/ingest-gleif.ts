// Ingestão de registos LEI do GLEIF (Global Legal Entity Identifier Foundation).
// Enriquece entidades PT com LEI, forma legal e dados de registo oficial — base
// para mapear propriedade transfronteiriça via relações parent/ultimate-parent.
// Lock próprio (não colide com outras ingestões). Invalida cache no fim para
// refletir novos cruzamentos registration_id↔entities.nif / legal_name↔name.
//
// Uso:
//   bun run ingest:gleif                        # PT, particionado (recupera TODOS os LEIs, >10k)
//   GLEIF_COUNTRY=ES bun run ingest:gleif       # outro país (ISO2)
//   GLEIF_MAX_PAGES=3 bun run ingest:gleif      # limita páginas POR PARTIÇÃO (smoke test)
//   GLEIF_PARTITION=0 bun run ingest:gleif      # single-pass legado (limitado a 10k pela API)

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestGleif } from "./sources/gleif/connector";

export async function runGleifIngest() {
  const country = process.env.GLEIF_COUNTRY || undefined;
  const maxPages = process.env.GLEIF_MAX_PAGES ? Number(process.env.GLEIF_MAX_PAGES) : undefined;
  // Particionado por defeito (contorna o teto de 10k da API). GLEIF_PARTITION=0 → single-pass.
  const partition = process.env.GLEIF_PARTITION !== "0";

  const result = await withLock("ingest:gleif", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('gleif') RETURNING id`;
    try {
      const { entities, skipped, pages, total } = await ingestGleif({ country, maxPages, partition });
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), records_seen = ${entities + skipped},
            records_upserted = ${entities}, status = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[gleif] ingestão_runs #${run.id}: ${entities} entidades, ${skipped} skipped, ${pages} páginas (total API=${total})`,
      );
      return { entities, skipped, pages, total };
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[gleif] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a ingerir registos LEI do GLEIF (entidades PT)…");
  const res = await runGleifIngest();
  console.log("gleif concluído", res);
  await sql.end();
}
