/**
 * Conector Fundos Europeus — PRR (Plano de Recuperação e Resiliência).
 *
 * Fonte:  Estrutura de Missão PRR / dados.gov.pt
 * Dataset: "dataset-estrutura-de-missao-prr-entidades-1"
 *          https://dados.gov.pt/pt/datasets/dataset-estrutura-de-missao-prr-entidades-1/
 *
 * Colunas nativas: cd_entidade, dt_referencia, nif_entidade, ds_entidade,
 *   papel_entidade, atividade_economica, localizacao_sede, valor_contratado,
 *   valor_pago, cd_projeto
 *
 * Fluxo:
 *  1. Resolve URL do XLSX mais recente via API uData dados.gov.pt
 *  2. Fetch do XLSX em memória
 *  3. archiveRaw (bytes originais em data/raw/ + source_files)
 *  4. XLSX → array de objectos via xlsx.utils.sheet_to_json
 *  5. mapEuGrant por linha (parser puro)
 *  6. upsertEuGrants (bulk, ON CONFLICT DO UPDATE)
 *
 * Nota: o dataset contém ~760k linhas (cada entidade × projecto).
 * Tolerante: erros de parse por linha são skipped com log.
 */

import * as XLSX from "xlsx";
import { resolveResourceUrl } from "../dados-gov/client";
import { archiveRaw } from "../../repo/source-files";
import { upsertEuGrants } from "../../repo/eu-grants";
import { mapEuGrant, type EuGrantCfg } from "./parse";

// Slug do dataset no dados.gov.pt (CKAN/uData)
const DATASET_SLUG = "dataset-estrutura-de-missao-prr-entidades-1";

// Configuração de mapeamento de colunas para o dataset PRR Entidades
const PRR_CFG: EuGrantCfg = {
  programme: "PRR",
  fund: "RRF",
  colNif: "nif_entidade",
  colName: "ds_entidade",
  colProject: "cd_projeto",
  colApproved: "valor_contratado",
  colPaid: "valor_pago",
  colMunicipality: "localizacao_sede",
};

const CHUNK_SIZE = 1000;
const SOURCE_NAME = "PRR Entidades";

/**
 * Ingestão de beneficiários/operações PRR (Estrutura de Missão / dados.gov.pt).
 * Tolerante: erros individuais não derrubam a ingestão; contagem de falhas é retornada.
 * Devolve { grants: number, skipped: number } — grants = linhas upsertadas.
 */
export async function ingestFundosEu(): Promise<{ grants: number; skipped: number }> {
  let totalGrants = 0;
  let totalSkipped = 0;

  try {
    // 1. Resolver URL do XLSX mais recente
    const url = await resolveResourceUrl(DATASET_SLUG, /\.(csv|xlsx)$/i);
    console.log(`[PRR Entidades] a descarregar: ${url}`);

    // 2. Fetch do XLSX
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 Mountain/1.0" },
    });
    if (!res.ok) throw new Error(`PRR Entidades XLSX HTTP ${res.status} — ${url}`);
    const arrBuf = await res.arrayBuffer();
    const bytes = new Uint8Array(arrBuf);

    // 3. archiveRaw — gravar bytes originais
    const fileName = `prr-entidades-${new Date().toISOString().slice(0, 10)}.xlsx`;
    await archiveRaw(
      { source: SOURCE_NAME, kind: "xlsx", fileName, url },
      Buffer.from(bytes),
    );
    console.log(`[PRR Entidades] arquivo: ${fileName} (${(bytes.length / 1024 / 1024).toFixed(1)} MB)`);

    // 4. XLSX → array de objectos (header 1 = usa primeira linha como chave)
    const wb = XLSX.read(bytes, { type: "array", cellDates: false });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, {
      defval: null,
      raw: true,
    });
    console.log(`[PRR Entidades] ${records.length} linhas a processar`);

    // 5 + 6. map + upsert em chunks
    const buffer: ReturnType<typeof mapEuGrant>[] = [];

    const flush = async () => {
      if (buffer.length === 0) return;
      const n = await upsertEuGrants(buffer);
      totalGrants += n;
      buffer.length = 0;
    };

    for (const rec of records) {
      try {
        const grant = mapEuGrant(rec, PRR_CFG);
        buffer.push(grant);
        if (buffer.length >= CHUNK_SIZE) await flush();
      } catch (err) {
        totalSkipped++;
        // log apenas o 1º skipped para não inundar o output
        if (totalSkipped === 1) {
          console.warn(`[PRR Entidades] linha skipped:`, (err as any)?.message ?? err);
        }
      }
    }
    await flush();

    console.log(
      `[PRR Entidades] concluído — ${totalGrants} grants upsertados, ${totalSkipped} skipped`,
    );
  } catch (err) {
    console.warn("[PRR Entidades] ingestão falhou:", (err as any)?.message ?? err);
  }

  return { grants: totalGrants, skipped: totalSkipped };
}
