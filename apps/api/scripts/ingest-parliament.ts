// Script de ingestão de iniciativas parlamentares da AR.
// Tolerante a falhas de rede: em caso de erro na fonte, termina com 0 registos inseridos.
// Uso: bun run apps/api/scripts/ingest-parliament.ts

import { sql } from "../src/db/client";
import { fetchInitiatives } from "../src/sources/parlamento/initiatives";
import { upsertInitiatives } from "../src/repo/parliament";

console.log("[ingest-parliament] a descarregar iniciativas da Assembleia da República…");

let count = 0;
try {
  const rows = await fetchInitiatives();
  if (rows.length === 0) {
    console.warn("[ingest-parliament] nenhuma iniciativa obtida (fonte indisponível ou vazia)");
  } else {
    count = await upsertInitiatives(rows);
    console.log(`[ingest-parliament] ${count} iniciativas inseridas/atualizadas`);
  }
} catch (err) {
  // Nunca rebenta — falha de rede ou bug no parser é logado e ignorado.
  console.error("[ingest-parliament] erro inesperado:", (err as Error).message);
}

await sql.end();
console.log(`[ingest-parliament] concluído (${count} registos)`);
