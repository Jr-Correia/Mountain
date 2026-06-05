// Ingestão CMVM (Portal do Investidor / SDI) → regulated_entities.
// Foco: entidades NÃO autorizadas (alertas de fraude) — categoria 'nao-autorizado'.
// Cruzamento de valor: regulated_entities.nif ↔ entities.nif; e o nome 'nao-autorizado'
// contra contratantes públicos é uma pista forte.
//
// ⚠️ As listas são renderizadas por JS (SPA OutSystems). Um GET simples devolve o
// shell React (0 linhas). Para correr a 100%, forneça HTML renderizado via:
//   CMVM_ALERTAS_CMVM_HTML=/path/alertas-cmvm.html
//   CMVM_ALERTAS_OUTRAS_HTML=/path/alertas-outras.html
// (capturado por um browser headless). Ver header de sources/cmvm/connector.ts.
//
// Lock: "ingest:cmvm" (3600 s) — evita runs paralelas.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestCmvm } from "./sources/cmvm/connector";

export async function runCmvmIngest() {
  const result = await withLock("ingest:cmvm", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('cmvm') RETURNING id`;
    try {
      const res = await ingestCmvm();
      const seen = res.alertasCmvm + res.alertasOutras;
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${seen},
            records_upserted = ${res.regulatedEntities},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[cmvm] ingestion_runs #${run.id}: ${res.regulatedEntities} upserted ` +
        `(alertas-cmvm=${res.alertasCmvm}, alertas-outras=${res.alertasOutras})`,
      );
      for (const n of res.notes) console.log(`[cmvm]   · ${n}`);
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
    console.warn("[cmvm] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("a ingerir entidades reguladas CMVM (alertas / não autorizadas)…");
  const res = await runCmvmIngest();
  console.log("cmvm concluído", res);
  await sql.end();
}
