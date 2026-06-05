/**
 * Parser PURO do conector SICO-eVM (mortalidade por concelho e semana).
 *
 * Fonte: https://github.com/dssg-pt/dados-SICOeVM (branch master)
 *   mortalidade_concelhos.csv — matriz "larga":
 *     - coluna 0 = "Semana" no formato WW-YYYY (ex: "01-2014" = semana 1 de 2014)
 *     - colunas 1..N = 1 por concelho; cada célula = nº de óbitos semanal (INT >= 0)
 *
 * Estratégia de mapeamento para o backbone genérico indicators/indicator_values:
 *   - 1 Indicator: "sico-evm:mortalidade-concelhos"
 *   - "despivota" a matriz → 1 IndicatorValue por célula (semana × concelho)
 *     - region_code / region = concelho (nome em minúsculas, como no CSV)
 *     - period = "YYYY-WNN" (ex: "2014-W01"); period_year derivado do ano
 *     - category = "" (a região carrega o concelho)
 *     - value = óbitos (parseNum; 0 preservado, "" → null)
 *     - dims = { concelho, semana } (semana = valor original WW-YYYY, preservação máxima)
 *
 * 100% pura — sem rede, sem BD, testável isoladamente.
 */

import type { Indicator, IndicatorValue } from "../../domain/indicator";
import { parseNum } from "../../utils/parse-num";

export interface MappedIndicator {
  indicator: Indicator;
  values: IndicatorValue[];
}

const INDICATOR: Indicator = {
  id: "sico-evm:mortalidade-concelhos",
  source: "SICO-eVM",
  code: "mortalidade-concelhos",
  name: "Mortalidade semanal por concelho (SICO-eVM)",
  theme: "saúde",
  unit: "óbitos",
  geoLevel: "concelho",
  periodicity: "semanal",
  sourceUrl: "https://github.com/dssg-pt/dados-SICOeVM",
  lastPeriod: null,
};

/**
 * Divide uma linha CSV simples (separador `,`, sem aspas — os dados SICO-eVM
 * não usam aspas nem vírgulas dentro de campos). Faz trim de cada campo para
 * absorver o espaço inicial das linhas de dados ("· 01-2014,...").
 */
function splitCsvRow(line: string): string[] {
  return line.split(",").map((c) => c.trim());
}

/**
 * Normaliza a coluna "Semana" (WW-YYYY) → "YYYY-WNN".
 * Ex: "01-2014" → "2014-W01". Devolve null se não reconhecer o formato.
 */
export function normalizeWeek(raw: string): { period: string; year: number } | null {
  const m = /^(\d{1,2})-(\d{4})$/.exec(raw.trim());
  if (!m) return null;
  const week = Number(m[1]);
  const year = Number(m[2]);
  if (!Number.isFinite(week) || week < 1 || week > 53) return null;
  const period = `${year}-W${String(week).padStart(2, "0")}`;
  return { period, year };
}

/**
 * Recebe o texto CSV de `mortalidade_concelhos.csv` e devolve { indicator, values }
 * prontos para upsert. Tolera BOM UTF-8, espaços iniciais nas linhas de dados,
 * separadores de linha CRLF/LF.
 */
export function mapSicoEvmConcelhos(rawCsv: string): MappedIndicator {
  // Remover BOM UTF-8
  const text = rawCsv.startsWith("﻿") ? rawCsv.slice(1) : rawCsv;

  const lines = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((l) => l.trim() !== "");

  // Precisa de cabeçalho + pelo menos 1 linha de dados
  if (lines.length < 2) {
    return { indicator: { ...INDICATOR, lastPeriod: null }, values: [] };
  }

  const header = splitCsvRow(lines[0]);
  // header[0] = "Semana"; restantes = nomes de concelhos
  const concelhos = header.slice(1);

  const values: IndicatorValue[] = [];
  let lastPeriod: string | null = null;

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvRow(lines[i]);
    const rawWeek = cols[0] ?? "";
    const wk = normalizeWeek(rawWeek);
    if (wk === null) continue; // linha sem período reconhecível → ignorar

    if (lastPeriod === null || wk.period > lastPeriod) lastPeriod = wk.period;

    for (let c = 0; c < concelhos.length; c++) {
      const concelho = concelhos[c];
      if (!concelho) continue;
      const rawValue = cols[c + 1] ?? "";

      values.push({
        indicatorId: INDICATOR.id,
        regionCode: concelho,
        region: concelho,
        period: wk.period,
        periodYear: wk.year,
        category: "",
        value: parseNum(rawValue),
        dims: { concelho, semana: rawWeek },
      });
    }
  }

  return { indicator: { ...INDICATOR, lastPeriod }, values };
}
