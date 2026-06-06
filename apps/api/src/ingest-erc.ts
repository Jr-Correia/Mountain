// Ingestão ERC — Registo de OCS / Transparência dos Media → media_ownership.
// Fonte pública: Google Sheets do Registo de OCS da ERC (listagem em erc.pt).
// Mapeia operador (titular do OCS) + responsáveis de programação/informação,
// cruzáveis com entities/contracts (owner_name) e politicians/company_officers.
//
// As participações qualificadas ≥5% / fluxos financeiros vivem na plataforma
// login-gated transparencia.erc.pt (sem acesso público) — ver connector.ts.
//
// Lock: "ingest:erc" (3600 s) — evita runs paralelas.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestErc } from "./sources/erc/connector";

export async function runErcIngest(opts: { limit?: number } = {}) {
  const result = await withLock("ingest:erc", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('erc') RETURNING id`;
    try {
      const { rows, sheetsProcessed, sheetsWithData } = await ingestErc(opts);
      await sql`
        UPDATE ingestion_runs
        SET finished_at      = now(),
            records_seen     = ${sheetsProcessed},
            records_upserted = ${rows},
            status           = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[erc] ingestion_runs #${run.id}: ` +
        `${sheetsProcessed} folhas processadas, ${sheetsWithData} com dados, ${rows} linhas`,
      );
      return { rows, sheetsProcessed, sheetsWithData };
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[erc] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  const limit = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : undefined;
  console.log(`a ingerir Registo de OCS (ERC)${limit ? ` — limit=${limit}` : ""}…`);
  const res = await runErcIngest({ limit });
  console.log("erc concluído", res);
  await sql.end();
}
