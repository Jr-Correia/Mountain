import { sql } from "./db/client";
import { dadosGovAmendmentsSource, parseAmendment } from "./sources/dados-gov/amendments";
import { upsertAmendments } from "./repo/amendments";
import type { Amendment } from "./domain/amendment";

/** Ingere as modificações contratuais de um ano (JSON do dados.gov.pt / IMPIC). */
export async function ingestAmendmentsYear(year: number) {
  const sourceName = `dados.gov.pt/portal-base/modificacoes/${year}`;
  const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES (${sourceName}) RETURNING id`;
  let seen = 0, upserted = 0;
  try {
    let batch: Amendment[] = [];
    for await (const raw of dadosGovAmendmentsSource(year).records()) {
      seen++;
      const a = parseAmendment(raw);
      if (!a.contractId) continue;
      batch.push(a);
      if (batch.length >= 1000) { upserted += await upsertAmendments(batch); batch = []; }
    }
    if (batch.length) upserted += await upsertAmendments(batch);
    await sql`UPDATE ingestion_runs SET finished_at = now(), records_seen = ${seen},
      records_upserted = ${upserted}, status = 'done' WHERE id = ${run.id}`;
    return { seen, upserted };
  } catch (e: any) {
    await sql`UPDATE ingestion_runs SET finished_at = now(), status = 'error',
      error = ${String(e?.message ?? e)} WHERE id = ${run.id}`;
    throw e;
  }
}

if (import.meta.main) {
  // Uso: bun run src/ingest-amendments.ts 2026          (um ano)
  //      bun run src/ingest-amendments.ts 2012 2026     (intervalo, inclusive)
  const a = Number(process.argv[2] ?? new Date().getFullYear());
  const b = process.argv[3] ? Number(process.argv[3]) : a;
  const [from, to] = a <= b ? [a, b] : [b, a];
  for (let y = from; y <= to; y++) {
    console.log(`a ingerir modificações ${y} de dados.gov.pt…`);
    try {
      const res = await ingestAmendmentsYear(y);
      console.log(`  ${y}:`, res);
    } catch (e: any) {
      console.error(`  ${y}: ERRO`, e?.message ?? e);
    }
  }
  await sql.end();
}
