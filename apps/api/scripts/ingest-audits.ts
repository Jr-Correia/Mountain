// Script de ingestão de relatórios/auditorias do Tribunal de Contas.
// Tolerante a falhas de rede: em caso de erro na fonte, termina com 0 registos inseridos.
// Uso: bun run apps/api/scripts/ingest-audits.ts

import { sql } from "../src/db/client";
import { fetchReports } from "../src/sources/tribunal-contas/reports";
import { upsertAudits } from "../src/repo/audits";

console.log("[ingest-audits] a descarregar relatórios do Tribunal de Contas…");

let count = 0;
try {
  const rows = await fetchReports();
  if (rows.length === 0) {
    console.warn("[ingest-audits] nenhum relatório obtido (fonte indisponível, vazia, ou seletores desatualizados)");
    console.warn("[ingest-audits] estado: [scraping/verificar] — inspeccionar HTML de tcontas.pt e afinar parseReports()");
  } else {
    count = await upsertAudits(rows);
    console.log(`[ingest-audits] ${count} relatórios inseridos/atualizados`);
  }
} catch (err) {
  // Nunca rebenta — falha de rede ou bug no parser é logado e ignorado.
  console.error("[ingest-audits] erro inesperado:", (err as Error).message);
}

await sql.end();
console.log(`[ingest-audits] concluído (${count} registos)`);
