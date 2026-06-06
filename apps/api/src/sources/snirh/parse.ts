/**
 * Parser PURO do conector SNIRH — Armazenamento Mensal nas Albufeiras
 * (Sistema Nacional de Informação de Recursos Hídricos, Agência Portuguesa do Ambiente).
 *
 * ──────────────────────────────────────────────────────────────────────────────
 * FONTE (recon ao vivo 05-Jun-2026)
 *
 * Página estável, parametrizável, SEM sessão:
 *   https://snirh.apambiente.pt/snirh/_dadossintese/albufeiras/tabelas/tabelageral.php
 *       ?percOUvolum=0&anohi={ANO}
 *   percOUvolum=0 → tabela em PERCENTAGEM de armazenamento (% da capacidade útil)
 *   anohi={ANO}   → ano hidrológico de referência; a página devolve TRÊS blocos:
 *
 *   Estrutura da matriz (HTML <table> clássico, charset ISO-8859-1):
 *     1. Cabeçalho: 12 colunas = bacias hidrográficas
 *        (ARADE, AVE, CÁVADO/RIBEIRAS COSTEIRAS, DOURO, GUADIANA, LIMA, MIRA,
 *         MONDEGO, RIBEIRAS DO ALGARVE, RIBEIRAS DO OESTE, SADO, TEJO)
 *     2. <!-- Capacidade total --> 1 linha = capacidade total por bacia (10^6 m³ = hm³)
 *     3. Bloco "Média (%)"  → média climatológica mensal (12 meses × 12 bacias)
 *     4. <!-- Anoh anterior --> bloco "{Y-1}/{Y}(%)"  → ano hidrológico anterior
 *     5. <!-- Anoh actual -->  bloco "{Y}/{Y+1}(%)"   → ano hidrológico pedido
 *
 *   Meses por bloco: OUT, NOV, DEZ, JAN, FEV, MAR, ABR, MAI, JUN, JUL, AGO, SET
 *   (ano hidrológico português: Outubro→Setembro).
 *   Mapeamento mês→ano civil: OUT/NOV/DEZ = primeiro ano; JAN..SET = segundo ano.
 *     Ex.: bloco "2024/25", OUT → 2024-10 ; JAN → 2025-01 ; SET → 2025-09.
 *
 * ──────────────────────────────────────────────────────────────────────────────
 * MAPEAMENTO → backbone genérico indicators / indicator_values
 *   1 Indicator: "snirh:armazenamento-albufeiras-pct"
 *     - region_code / region = bacia hidrográfica (nome canónico em maiúsculas)
 *     - period = "YYYY-MM" (civil, derivado do mês × ano hidrológico)
 *     - category = "" (a região carrega a bacia)
 *     - value = % de armazenamento (parseNum; "n/d"/"" → null)
 *     - dims = { bacia, mes, ano_hidrologico, capacidade_hm3 }
 *   O bloco "Média (%)" é IGNORADO no despivot principal (é climatologia, não
 *   uma observação datada) — fica disponível via getRowsForBlock se necessário.
 *
 * 100% puro — sem rede, sem BD, sem libs de DOM. Testável isoladamente.
 */

import type { Indicator, IndicatorValue } from "../../domain/indicator";
import { parseNum } from "../../utils/parse-num";

export interface MappedIndicator {
  indicator: Indicator;
  values: IndicatorValue[];
}

/** Ordem dos meses do ano hidrológico português (Outubro→Setembro). */
const HYDRO_MONTHS: Record<string, number> = {
  OUT: 10, NOV: 11, DEZ: 12,
  JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6, JUL: 7, AGO: 8, SET: 9,
};

const INDICATOR_PCT_ID = "snirh:armazenamento-albufeiras-pct";

const INDICATOR_PCT: Indicator = {
  id: INDICATOR_PCT_ID,
  source: "SNIRH",
  code: "armazenamento-albufeiras-pct",
  name: "Armazenamento mensal nas albufeiras por bacia hidrográfica (% da capacidade)",
  theme: "ambiente",
  unit: "%",
  geoLevel: "bacia hidrográfica",
  periodicity: "mensal",
  sourceUrl:
    "https://snirh.apambiente.pt/snirh/_dadossintese/albufeiras/tabelas/tabelageral.php",
  lastPeriod: null,
};

// ── descodificação mínima de entidades HTML usadas pela página ────────────────

/** Descodifica as entidades HTML que a página SNIRH realmente emite. */
function decodeEntities(s: string): string {
  return s
    .replace(/&eacute;/g, "é")
    .replace(/&aacute;/g, "á")
    .replace(/&atilde;/g, "ã")
    .replace(/&ccedil;/g, "ç")
    .replace(/&ocirc;/g, "ô")
    .replace(/&oacute;/g, "ó")
    .replace(/&iacute;/g, "í")
    .replace(/&uacute;/g, "ú")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/** Remove tags e normaliza espaços de uma célula <td>. */
function cellText(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

/** Extrai o conteúdo bruto (com tags) de cada <td> de uma linha <tr>. */
function tdCells(rowHtml: string): string[] {
  const out: string[] = [];
  const re = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rowHtml)) !== null) out.push(m[1]);
  return out;
}

/** Parte o HTML completo em linhas <tr>…</tr>. */
function trRows(html: string): string[] {
  const out: string[] = [];
  const re = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) out.push(m[1]);
  return out;
}

// ── estrutura intermédia ─────────────────────────────────────────────────────

export interface ParsedTable {
  /** Nomes canónicos das bacias, na ordem das colunas. */
  bacias: string[];
  /** Capacidade total por bacia (hm³), alinhada com `bacias`. */
  capacidadesHm3: (number | null)[];
  /** Blocos por rótulo: "Média", "2023/24", "2024/25", … */
  blocks: ParsedBlock[];
}

export interface ParsedBlock {
  /** Rótulo do bloco tal como na página: "Média", "2023/24", "2024/25". */
  label: string;
  /** Primeiro ano civil do ano hidrológico (null no bloco "Média"). */
  startYear: number | null;
  /** Linhas mês→valores: { mes: "OUT", values: [...por bacia] }. */
  rows: { mes: string; values: (number | null)[] }[];
}

/**
 * Faz parse da tabela `tabelageral.php` (HTML cru, ISO-8859-1 já decodificado
 * para string) → estrutura intermédia com bacias, capacidades e blocos.
 *
 * Robusto a espaços/quebras de linha; ancora-se nas classes de célula reais
 * (`tbl_tit1` = bacia, `tbl_tit2` = rótulo de bloco, `tbl_val2` = mês/valor)
 * e nos comentários de bloco da página.
 */
export function parseTabelaGeral(rawHtml: string): ParsedTable {
  const html = rawHtml.startsWith("﻿") ? rawHtml.slice(1) : rawHtml;
  const rows = trRows(html);

  const bacias: string[] = [];
  const capacidadesHm3: (number | null)[] = [];
  const blocks: ParsedBlock[] = [];

  let current: ParsedBlock | null = null;

  for (const row of rows) {
    if (tdCells(row).length === 0) continue;

    // Cabeçalho das bacias: várias células com class tbl_tit1.
    const titCells = pickByClass(row, "tbl_tit1");
    if (titCells.length >= 6 && bacias.length === 0) {
      for (const t of titCells) {
        const txt = cellText(t);
        if (txt) bacias.push(canonicalBacia(txt));
      }
      continue;
    }

    // Linha de capacidade total: contém o rótulo "Capacidade Total" e valores.
    if (/Capacidade\s*Total/i.test(cellText(row)) && capacidadesHm3.length === 0) {
      const vals = pickByClass(row, "tbl_val2");
      for (const v of vals) capacidadesHm3.push(parseNum(cellText(v)));
      continue;
    }

    // Rótulo de bloco: célula tbl_tit2 com rowspan (ex.: "2023/24(%)" ou "Média (%)").
    const blockLabelCell = pickByClassWithRowspan(row, "tbl_tit2")[0];
    if (blockLabelCell) {
      const label = normalizeBlockLabel(cellText(blockLabelCell));
      current = { label, startYear: startYearOf(label), rows: [] };
      blocks.push(current);
    }

    // Linha de dados de um bloco: começa por um mês conhecido (tbl_val2).
    const valCells = pickByClass(row, "tbl_val2");
    if (current && valCells.length >= 1) {
      // O 1.º tbl_val2 que seja um mês marca o início da linha mensal.
      const texts = valCells.map(cellText);
      const monthIdx = texts.findIndex((t) => HYDRO_MONTHS[t.toUpperCase()] != null);
      if (monthIdx >= 0) {
        const mes = texts[monthIdx].toUpperCase();
        const values = texts.slice(monthIdx + 1).map((t) => parseNum(t));
        current.rows.push({ mes, values });
      }
    }
  }

  return { bacias, capacidadesHm3, blocks };
}

// ── helpers de extracção por classe ──────────────────────────────────────────

/** Extrai o conteúdo interno de todas as <td class="X"> de uma linha. */
function pickByClass(rowHtml: string, cls: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<td\\b[^>]*class="${cls}"[^>]*>([\\s\\S]*?)<\\/td>`, "gi");
  let m: RegExpExecArray | null;
  while ((m = re.exec(rowHtml)) !== null) out.push(m[1]);
  return out;
}

/** Como pickByClass mas só para <td> que também tenham rowspan (rótulo de bloco). */
function pickByClassWithRowspan(rowHtml: string, cls: string): string[] {
  const out: string[] = [];
  const re = /<td\b([^>]*)>([\s\S]*?)<\/td>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rowHtml)) !== null) {
    const attrs = m[1];
    if (new RegExp(`class="${cls}"`, "i").test(attrs) && /rowspan/i.test(attrs)) {
      out.push(m[2]);
    }
  }
  return out;
}

// ── normalização de bacias e rótulos ─────────────────────────────────────────

/** Normaliza o nome da bacia para forma canónica (maiúsculas, espaço único). */
export function canonicalBacia(name: string): string {
  return cellText(name).toUpperCase().replace(/\s+/g, " ").trim();
}

/** "Média (%)" → "Média"; "2023/24(%)" → "2023/24". */
function normalizeBlockLabel(raw: string): string {
  const t = raw.replace(/\(%\)/g, "").replace(/\s+/g, " ").trim();
  const m = /(\d{4})\/(\d{2,4})/.exec(t);
  if (m) {
    const y1 = m[1];
    let y2 = m[2];
    if (y2.length === 2) y2 = y1.slice(0, 2) + y2; // "24" → "2024"
    return `${y1}/${y2}`;
  }
  return t; // "Média"
}

/** Primeiro ano civil de um rótulo de bloco; null se não tiver ano (Média). */
export function startYearOf(label: string): number | null {
  const m = /^(\d{4})\//.exec(label);
  return m ? Number(m[1]) : null;
}

/**
 * Converte (mês hidrológico, ano civil inicial) → período civil "YYYY-MM".
 * OUT/NOV/DEZ pertencem ao primeiro ano; JAN..SET ao ano seguinte.
 */
export function hydroPeriod(mes: string, startYear: number): { period: string; year: number } | null {
  const mm = HYDRO_MONTHS[mes.toUpperCase()];
  if (mm == null) return null;
  const year = mm >= 10 ? startYear : startYear + 1;
  return { period: `${year}-${String(mm).padStart(2, "0")}`, year };
}

// ── mapper principal → indicator + values ────────────────────────────────────

/**
 * Recebe o HTML de `tabelageral.php` (percentagem) e devolve { indicator, values }
 * prontos para upsert. Despivota TODOS os blocos com ano (ignora "Média").
 * Cada célula → 1 IndicatorValue (bacia × mês civil).
 */
export function mapSnirhArmazenamento(rawHtml: string): MappedIndicator {
  const table = parseTabelaGeral(rawHtml);
  const { bacias, capacidadesHm3 } = table;

  const values: IndicatorValue[] = [];
  let lastPeriod: string | null = null;

  for (const block of table.blocks) {
    if (block.startYear == null) continue; // bloco "Média" (climatologia) → ignorar
    for (const { mes, values: rowVals } of block.rows) {
      const p = hydroPeriod(mes, block.startYear);
      if (p == null) continue;
      if (lastPeriod === null || p.period > lastPeriod) lastPeriod = p.period;

      for (let c = 0; c < bacias.length; c++) {
        const bacia = bacias[c];
        if (!bacia) continue;
        const cap = capacidadesHm3[c] ?? null;
        values.push({
          indicatorId: INDICATOR_PCT_ID,
          regionCode: bacia,
          region: bacia,
          period: p.period,
          periodYear: p.year,
          category: "",
          value: rowVals[c] ?? null,
          dims: {
            bacia,
            mes,
            ano_hidrologico: block.label,
            ...(cap != null ? { capacidade_hm3: String(cap) } : {}),
          },
        });
      }
    }
  }

  return { indicator: { ...INDICATOR_PCT, lastPeriod }, values };
}

export { INDICATOR_PCT_ID, INDICATOR_PCT, HYDRO_MONTHS };
