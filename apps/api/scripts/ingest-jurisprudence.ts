/**
 * Script de ingestão de acórdãos do DGSI.
 * Tolerante a falhas de rede e de parse.
 * Uso: bun run apps/api/scripts/ingest-jurisprudence.ts
 *
 * Estado fetch real: [scraping/verificar]
 * O DGSI usa Lotus Notes Domino — a estrutura HTML pode não estar mapeada
 * corretamente. Se count=0, verifica parseAcordaos com um fixture local.
 */

import { sql } from "../src/db/client";
import { fetchAllAcordaos } from "../src/sources/dgsi/acordaos";
import { upsertJurisprudence } from "../src/repo/jurisprudence";

console.log("[ingest-jurisprudence] a descarregar acórdãos do DGSI…");

let count = 0;
try {
  const rows = await fetchAllAcordaos();
  if (rows.length === 0) {
    console.warn(
      "[ingest-jurisprudence] nenhum acórdão obtido " +
      "(fonte indisponível, HTML não reconhecido ou sem resultados) — [scraping/verificar]",
    );
  } else {
    count = await upsertJurisprudence(rows);
    console.log(`[ingest-jurisprudence] ${count} acórdãos inseridos/atualizados`);
  }
} catch (err) {
  // Nunca rebenta — falha de rede ou bug de parse é logado e ignorado.
  console.error("[ingest-jurisprudence] erro inesperado:", (err as Error).message);
}

await sql.end();
console.log(`[ingest-jurisprudence] concluído (${count} registos)`);
