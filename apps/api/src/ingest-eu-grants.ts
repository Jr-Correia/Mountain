// Ingestão de beneficiários/operações de Fundos Europeus (PRR Entidades).
// Dataset: "Estrutura de Missão PRR — Entidades" (dados.gov.pt)
// Lock próprio (não colide com contratos/indicadores).
// Invalida cache no fim para refletir novos cruzamentos NIF↔eu_grants.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestFundosEu } from "./sources/fundos-eu/connector";

export async function runEuGrantsIngest() {
  const result = await withLock("ingest:eu-grants", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('eu-grants') RETURNING id`;
    try {
      const { grants, skipped } = await ingestFundosEu();
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), records_seen = ${grants + skipped},
            records_upserted = ${grants}, status = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(`[eu-grants] ingestão_runs #${run.id}: ${grants} grants, ${skipped} skipped`);
      return { grants, skipped };
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[eu-grants] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a ingerir beneficiários PRR (Estrutura de Missão — Entidades)…");
  const res = await runEuGrantsIngest();
  console.log("eu-grants concluído", res);
  await sql.end();
}
