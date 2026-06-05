// Ingestão do "Financiamento dos Partidos" (ECFP / Tribunal Constitucional).
// Fonte: www.tribunalconstitucional.pt/tc → Entidade das Contas e Financiamentos
//        Políticos → "Financiamento Partidário" → contas anuais (PDF) por partido.
//
// Extrai as rubricas de financiamento AGREGADAS (subvenções públicas, donativos,
// quotas/contribuições) por partido/ano. A fonte NÃO publica detalhe por doador
// (decisão CADA + RGPD, abr/2026) — donor_name/donor_nif ficam NULL. Vários PDFs
// são digitalizados (sem texto) e são saltados. Depende de `pdftotext`
// (poppler-utils), como o conetor `eleitos`.
//
// Lock: "ingest:financiamento" (3600 s). Anos via env YEARS="2024,2023" (default:
// ano corrente − 1).

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestFinanciamentoPartidos } from "./sources/financiamento-partidos/connector";

export async function runFinanciamentoIngest(opts: { years?: number[] } = {}) {
  const result = await withLock("ingest:financiamento", 3600, async () => {
    const [run] = await sql`
      INSERT INTO ingestion_runs (source) VALUES ('financiamento-partidos') RETURNING id`;
    try {
      const res = await ingestFinanciamentoPartidos(opts);
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${res.pdfsSeen},
            records_upserted = ${res.rowsUpserted},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[financiamento] ingestion_runs #${run.id}: ` +
          `anos=${res.years.join(",")} pdfs=${res.pdfsSeen} comTexto=${res.pdfsWithText} ` +
          `linhas=${res.rowsUpserted} gaps=${res.gaps.length}`,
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
    console.warn("[financiamento] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  const years = process.env.YEARS
    ? process.env.YEARS.split(",").map((y) => parseInt(y.trim(), 10)).filter(Number.isFinite)
    : undefined;
  console.log(`a ingerir Financiamento dos Partidos (ECFP)${years ? ` — anos=${years.join(",")}` : ""}…`);
  const res = await runFinanciamentoIngest({ years });
  console.log("financiamento concluído", res);
  await sql.end();
}
