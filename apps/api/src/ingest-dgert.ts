// Ingestão de "Entidades Formadoras Certificadas DGERT".
// Fonte: Balcão DGERT (Certifica) — API BI TableReport (JSON) do portal de
// pesquisa de entidades certificadas. Liga ENTIDADE ↔ NIF para cruzamento com
// contracts (contractor_nif) e eu_grants (beneficiary_nif): uma entidade de
// formação certificada que ganha subvenções FSE/PRR é um lead.
//
// Lock: "ingest:dgert" (3600 s).

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestDgert } from "./sources/dgert/connector";

export async function runDgertIngest(
  opts: { rpp?: number; maxPages?: number } = {},
) {
  const result = await withLock("ingest:dgert", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('dgert') RETURNING id`;
    try {
      const r = await ingestDgert(opts);
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${r.parsed},
            records_upserted = ${r.rows},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[dgert] ingestion_runs #${run.id}: ` +
        `${r.pagesFetched} páginas, ${r.parsed} parseadas, ${r.rows} upsertadas ` +
        `(total fonte=${r.totalRecords})`,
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
    console.warn("[dgert] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  const rpp = process.env.DGERT_RPP ? Number(process.env.DGERT_RPP) : undefined;
  const maxPages = process.env.DGERT_MAX_PAGES ? Number(process.env.DGERT_MAX_PAGES) : undefined;
  console.log("a ingerir Entidades Formadoras Certificadas DGERT…");
  const res = await runDgertIngest({ rpp, maxPages });
  console.log("dgert concluído", res);
  await sql.end();
}
