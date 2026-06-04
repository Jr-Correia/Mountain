// Ingestão de administradores/gerentes de empresas (atos societários públicos IRN/MJ).
// Fonte: publicacoes.mj.pt — substituto legal aberto do RCBE.
// ⚠️  NÃO é o RCBE (beneficiário efetivo — legalmente restrito).
//     Estes são atos societários PÚBLICOS (gerentes/administradores nomeados/cessados).
//
// Acesso: reCAPTCHA v3 protege o endpoint de pesquisa.
//   → Sem MJAS_RECAPTCHA_TOKEN: conector tenta mas reporta 0 results (tolerante).
//   → Com MJAS_RECAPTCHA_TOKEN: ingestão completa.
// Lock: "ingest:company-officers" (3600 s) — evita runs paralelas.

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import { ingestCompanyOfficers } from "./sources/atos-societarios/connector";

export async function runCompanyOfficersIngest(opts: { limit?: number } = {}) {
  const result = await withLock("ingest:company-officers", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('company-officers') RETURNING id`;
    try {
      const { officers, nifsProcessed, nifsWithResults } = await ingestCompanyOfficers(opts);
      await sql`
        UPDATE ingestion_runs
        SET finished_at     = now(),
            records_seen    = ${nifsProcessed},
            records_upserted = ${officers},
            status          = 'done'
        WHERE id = ${run.id}`;
      await cacheInvalidateAll();
      console.log(
        `[company-officers] ingestion_runs #${run.id}: ` +
        `${nifsProcessed} NIFs processados, ${nifsWithResults} com resultados, ${officers} officers`,
      );
      return { officers, nifsProcessed, nifsWithResults };
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[company-officers] ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  const limit = process.env.LIMIT ? parseInt(process.env.LIMIT, 10) : 200;
  console.log(`a ingerir administradores/gerentes (atos societários IRN/MJ) — limit=${limit}…`);
  if (!process.env.MJAS_RECAPTCHA_TOKEN) {
    console.warn(
      "[company-officers] AVISO: MJAS_RECAPTCHA_TOKEN não definido. " +
      "O endpoint de pesquisa está protegido por reCAPTCHA v3; " +
      "sem token a ingestão reportará 0 results. " +
      "Ver docs/data-catalog.md §company_officers para instruções.",
    );
  }
  const res = await runCompanyOfficersIngest({ limit });
  console.log("company-officers concluído", res);
  await sql.end();
}
