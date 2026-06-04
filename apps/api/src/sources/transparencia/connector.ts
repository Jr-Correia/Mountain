/**
 * Conector Transparência — emprego público (DGAEP / dados.gov.pt).
 *
 * Fonte:  Portal Transparência / DGAEP
 * Dataset: "evolucao-do-numero-de-trabalhadores-na-administracao-publica"
 *          https://dados.gov.pt/pt/datasets/evolucao-do-numero-de-trabalhadores-na-administracao-publica/
 *
 * Fluxo:
 *  1. Resolve URL do XLSX mais recente via API uData dados.gov.pt
 *  2. Faz fetch do XLSX em memória
 *  3. Converte a primeira sheet para texto CSV (via xlsx.utils.sheet_to_csv)
 *  4. archiveRaw — persiste bytes em disco + source_files
 *  5. mapTransparencia — parser puro → 2 indicadores × N valores
 *  6. upsertIndicator + upsertIndicatorValues
 */

import * as XLSX from "xlsx";
import { resolveResourceUrl } from "../dados-gov/client";
import { archiveRaw } from "../../repo/source-files";
import { upsertIndicator, upsertIndicatorValues } from "../../repo/indicators";
import { mapTransparencia } from "./parse";

// Slug do dataset no dados.gov.pt (CKAN/uData)
const DATASET_SLUG = "evolucao-do-numero-de-trabalhadores-na-administracao-publica";

/**
 * Ingestão de emprego público (Portal Transparência / DGAEP).
 * Tolerante: erros individuais são logged mas não relançados.
 * Devolve { indicators, values } com as contagens totais upsertadas.
 */
export async function ingestTransparencia(): Promise<{ indicators: number; values: number }> {
  let totalIndicators = 0;
  let totalValues = 0;

  try {
    // 1. Resolver URL do XLSX mais recente
    const url = await resolveResourceUrl(DATASET_SLUG, /\.xlsx$/i);
    console.log(`[Transparência] a descarregar: ${url}`);

    // 2. Fetch
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 Mountain/1.0" } });
    if (!res.ok) throw new Error(`Transparência XLSX HTTP ${res.status} — ${url}`);
    const arrBuf = await res.arrayBuffer();
    const bytes = new Uint8Array(arrBuf);

    // 3. Converter XLSX → CSV (1.ª sheet)
    const wb = XLSX.read(bytes, { type: "array", cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];

    // Extrair dados como array de arrays para formatar datas como "YYYY-QN"
    const sheetData = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: null, raw: false });

    // Formatar datas: XLSX.read com cellDates=true converte-as, mas sheet_to_csv perde o formato.
    // Vamos construir o CSV manualmente para garantir "YYYY-QN".
    const csvLines: string[] = [];
    for (let i = 0; i < sheetData.length; i++) {
      const row = sheetData[i] as (string | null)[];
      if (i === 0) {
        // Cabeçalho: manter como está
        csvLines.push(row.map((c) => (c == null ? "" : String(c))).join(";"));
        continue;
      }
      // Formatar colunas de data (índices 0 e 1) que chegam como "12/31/2025"
      const formatted = row.map((cell, colIdx) => {
        if (cell == null || cell === "") return "";
        if (colIdx === 0 || colIdx === 1) {
          // Tentar converter data: "MM/DD/YYYY" → "YYYY-QN"
          const formatted = formatDateToQuarter(String(cell));
          return formatted ?? String(cell);
        }
        return String(cell);
      });
      csvLines.push(formatted.join(";"));
    }
    const csvText = csvLines.join("\n");

    // 4. archiveRaw — gravar bytes originais do XLSX
    const fileName = `transparencia-emprego-ap-${new Date().toISOString().slice(0, 10)}.xlsx`;
    await archiveRaw(
      { source: "Transparência", kind: "xlsx", fileName, url },
      Buffer.from(bytes),
    );

    // 5. Mapear com o parser puro
    const mapped = mapTransparencia(csvText);

    if (mapped.length === 0) {
      console.warn("[Transparência] parser devolveu 0 indicadores — ignorado");
      return { indicators: 0, values: 0 };
    }

    // 6. Upsert
    for (const { indicator, values } of mapped) {
      try {
        await upsertIndicator(indicator);
        const n = await upsertIndicatorValues(values);
        totalIndicators++;
        totalValues += n;
        console.log(
          `[Transparência] ${indicator.id} OK — ${n} valores (${indicator.name.slice(0, 60)})`,
        );
      } catch (err) {
        console.warn(`[Transparência] upsert ${indicator.id} erro:`, err);
      }
    }
  } catch (err) {
    console.warn("[Transparência] ingestão falhou:", (err as any)?.message ?? err);
  }

  return { indicators: totalIndicators, values: totalValues };
}

// ── utilitário de formatação de data ─────────────────────────────────────────

/**
 * Converte "MM/DD/YYYY" ou "YYYY-MM-DDTHH:MM:SS.000Z" → "YYYY-QN".
 * Devolve null se não reconhecer o formato.
 */
function formatDateToQuarter(s: string): string | null {
  let year: number;
  let month: number;

  // ISO ou date string com year primeiro
  const isoM = /^(\d{4})-(\d{2})-\d{2}/.exec(s);
  if (isoM) {
    year = Number(isoM[1]);
    month = Number(isoM[2]);
  } else {
    // M/D/YYYY ou MM/DD/YYYY
    const usM = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim());
    if (!usM) return null;
    month = Number(usM[1]);
    year = Number(usM[3]);
  }

  const q = Math.ceil(month / 3);
  return `${year}-Q${q}`;
}
