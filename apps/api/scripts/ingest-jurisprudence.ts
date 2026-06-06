/**
 * Script de ingestão de acórdãos do DGSI (jurisprudência).
 * Tolerante a falhas de rede e de parse.
 *
 * Uso: bun run apps/api/scripts/ingest-jurisprudence.ts [SearchMax] [enrichPerCourt]
 *
 * Recon 2026-06-05: pesquisa full-text Domino por tribunal
 *   http://www.dgsi.pt/<base>.nsf/<viewId>?SearchView&Query=...&SearchMax=N
 * Tribunais: STJ + Relações de Lisboa/Porto/Coimbra/Évora/Guimarães.
 * Foco: descritores de corrupção/peculato/prevaricação/tráfico de influência.
 */

import { sql } from "../src/db/client";
import { ingestJurisprudence } from "../src/sources/dgsi/connector";

const count = Number(process.argv[2] ?? 50);
const enrichPerCourt = Number(process.argv[3] ?? 5);

console.log(
  `[ingest-jurisprudence] a descarregar acórdãos do DGSI ` +
    `(SearchMax=${count}, enrich=${enrichPerCourt}/tribunal)…`,
);

let acordaos = 0;
try {
  const res = await ingestJurisprudence({ count, enrichPerCourt });
  acordaos = res.acordaos;
  console.log("[ingest-jurisprudence] por tribunal:", res.byCourt);
} catch (err) {
  // Nunca rebenta — falha de rede ou bug de parse é logado e ignorado.
  console.error("[ingest-jurisprudence] erro inesperado:", (err as Error).message);
}

await sql.end();
console.log(`[ingest-jurisprudence] concluído (${acordaos} registos)`);
