import { sql } from "./db/client";
import { runIngest } from "./ingest";
import { warmCache } from "./warm";
import { refreshMatViews } from "./matviews";
import { dadosGovContractsSource, parseDadosGovContract } from "./sources/dados-gov/contracts";

/** Ingere contratos nacionais (Portal BASE / IMPIC) por ano, via dados.gov.pt. */
export async function ingestContractsYear(year: number) {
  return runIngest(dadosGovContractsSource(year), {
    sourceName: `dados.gov.pt/portal-base/contratos/${year}`,
    parse: parseDadosGovContract,
    skipWarm: true, // aquece-se uma vez no fim do backfill (não por ano)
  });
}

if (import.meta.main) {
  // Uso: bun run src/ingest-contracts.ts 2026            (um ano)
  //      bun run src/ingest-contracts.ts 2023 2026       (intervalo, inclusive)
  const a = Number(process.argv[2] ?? new Date().getFullYear());
  const b = process.argv[3] ? Number(process.argv[3]) : a;
  const [from, to] = a <= b ? [a, b] : [b, a];
  for (let y = from; y <= to; y++) {
    console.log(`a ingerir contratos ${y} de dados.gov.pt (Portal BASE / IMPIC)…`);
    try {
      const res = await ingestContractsYear(y);
      console.log(`  ${y}:`, res);
    } catch (e: any) {
      console.error(`  ${y}: ERRO`, e?.message ?? e);
    }
  }
  console.log("a recriar tabelas-resumo e a pré-aquecer a cache…");
  await refreshMatViews().catch((e) => console.error("refresh MV falhou:", e?.message ?? e));
  await warmCache().catch((e) => console.error("warm falhou:", e?.message ?? e));
  await sql.end();
}
