// Ingestão de "Registo de Eleitos Locais" (SGMAI / SIREL).
// Fonte: www.sg.mai.gov.pt — Presidentes de Câmara Municipal + de Junta de Freguesia.
// Liga PESSOA ↔ MUNICÍPIO ↔ PERÍODO para deteção de conflito de interesses
// (autarca cuja empresa ganha contratos no seu município).
//
// Os ficheiros são PDF → o conetor usa `pdftotext -layout` (poppler-utils) para
// converter em texto e parsear. Lock: "ingest:eleitos" (3600 s).

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestEleitos } from "./sources/eleitos/connector";

export async function runEleitosIngest(
  opts: { mandateStart?: string | null; mandateEnd?: string | null } = {},
) {
  const result = await withLock("ingest:eleitos", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('eleitos') RETURNING id`;
    try {
      const r = await ingestEleitos(opts);
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${r.filesProcessed},
            records_upserted = ${r.rows},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[eleitos] ingestion_runs #${run.id}: ` +
        `${r.filesProcessed} PDFs descarregados, ${r.filesParsed} parseados, ` +
        `${r.rows} eleitos (pdftotext=${r.pdftextAvailable})`,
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
    console.warn("[eleitos] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  // Autárquicas de 2025 → mandato 2025-2029 (datas indicativas; ajustáveis).
  const mandateStart = process.env.MANDATE_START ?? "2025-10-12";
  const mandateEnd = process.env.MANDATE_END ?? null;
  console.log("a ingerir Registo de Eleitos Locais (SGMAI/SIREL)…");
  const res = await runEleitosIngest({ mandateStart, mandateEnd });
  console.log("eleitos concluído", res);
  await sql.end();
}
