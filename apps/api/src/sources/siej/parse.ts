/**
 * Parser PURO do conector SIEJ — "Crimes registados pelas autoridades policiais
 * por município" (DGPJ / Estatísticas da Justiça).
 *
 * Fonte: dados.gov.pt → dataset "Crimes registados (2014-1993) por localização"
 *   ficheiro: Crimesregistados20141993porlocalizacao.xlsx
 *   (publicado pela Direção-Geral da Política de Justiça / SIEJ)
 *
 * É a ÚNICA série de criminalidade com granularidade de MUNICÍPIO disponível
 * como dado aberto. A série moderna do SIEJ (estatisticas.justica.gov.pt /
 * numeros.justica.gov.pt) e o dataset nacional da API só descem a NUTS — que é
 * redundante com a série INE já ingerida. Esta cobre 1993–2014 por município
 * (308 municípios + ilhas + "N.E."), 22 anos.
 *
 * Formato da sheet (matriz "larga", extraída pelo conector com
 * XLSX.utils.sheet_to_json header:1 → string[][]):
 *
 *   col 0 = "Distrito (Infração)"   (ex.: "Aveiro")
 *   col 1 = "Município (Infração)"  (ex.: "Águeda")
 *   col 2..N = "<ANO> Nº Crimes"    (ex.: "2014 Nº Crimes", … "1993 Nº Crimes")
 *
 *   Células de valor: número com separador de milhares por vírgula ("1,392"),
 *   ou ".." (segredo estatístico / resultado nulo protegido) → null.
 *   A última linha tem Distrito="N.E." / Município="N.E." (Não Especificado):
 *   observações reais sem localização atribuída — preservadas (extração máxima).
 *
 * Estratégia de mapeamento para o backbone genérico indicators/indicator_values:
 *   - 1 Indicator: "siej:crimes-registados-municipio"
 *   - despivota a matriz → 1 IndicatorValue por célula (município × ano)
 *     - region_code / region = município
 *     - period = "YYYY"; period_year = ano
 *     - category = "" (a região carrega o município; sem subtipo de crime nesta tabela)
 *     - value = nº de crimes (null se "..")
 *     - dims = { distrito, municipio } — preservação máxima das dimensões
 *
 * 100% puro — sem rede, sem BD, sem XLSX. Testável isoladamente.
 */

import type { Indicator, IndicatorValue } from "../../domain/indicator";

export interface MappedIndicator {
  indicator: Indicator;
  values: IndicatorValue[];
}

const SOURCE_URL =
  "https://dados.gov.pt/pt/datasets/crimes-registados-2014-1993-por-localizacao/";

const INDICATOR: Indicator = {
  id: "siej:crimes-registados-municipio",
  source: "SIEJ",
  code: "crimes-registados-municipio",
  name: "Crimes registados pelas autoridades policiais, por município (1993–2014)",
  theme: "justiça",
  unit: "N.º",
  geoLevel: "município",
  periodicity: "anual",
  sourceUrl: SOURCE_URL,
  lastPeriod: null,
};

/**
 * Converte uma célula de contagem de crimes em número.
 *   "1,392" → 1392   (vírgula = separador de milhares, NÃO decimal)
 *   "3"     → 3
 *   ".."    → null    (segredo estatístico)
 *   ""/null → null
 * Import-free e puro.
 */
export function parseCrimeCount(v: unknown): number | null {
  if (v == null) return null;
  const s = String(v).trim();
  if (s === "" || s === ".." || s === "..." || s === "-" || s === "N.E." || s === "n.d.") {
    return null;
  }
  // Remover separadores de milhares (vírgula ou espaço) — os valores são inteiros.
  const cleaned = s.replace(/[,\s]/g, "");
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Extrai o ano ("2014 Nº Crimes" → 2014). Devolve null se não houver ano. */
export function yearFromHeader(h: unknown): number | null {
  if (h == null) return null;
  const m = /(\d{4})/.exec(String(h));
  return m ? Number(m[1]) : null;
}

/**
 * Mapeia a matriz 2D (string[][]) da sheet para { indicator, values }.
 * Tolera:
 *   - matriz vazia ou só com cabeçalho → values: []
 *   - linhas sem distrito/município → ignoradas
 *   - colunas de ano em qualquer ordem (a ordem real é decrescente 2014→1993)
 */
export function mapSiejCrimesMunicipio(matrix: string[][]): MappedIndicator {
  if (!matrix || matrix.length < 2) {
    return { indicator: { ...INDICATOR, lastPeriod: null }, values: [] };
  }

  const header = matrix[0] ?? [];

  // Descobrir as colunas de ano (índice → ano). Espera-se distrito em 0,
  // município em 1, anos a partir de 2; mas detetamos por conteúdo do cabeçalho
  // para resistir a alterações de layout.
  const yearCols: { idx: number; year: number }[] = [];
  for (let c = 2; c < header.length; c++) {
    const y = yearFromHeader(header[c]);
    if (y != null) yearCols.push({ idx: c, year: y });
  }
  if (yearCols.length === 0) {
    return { indicator: { ...INDICATOR, lastPeriod: null }, values: [] };
  }

  // Dedupe por (município, ano). O ficheiro lista alguns municípios das ilhas
  // DUAS VEZES: uma sob a ilha detalhada (com valor real) e outra sob um
  // agrupamento mais lato (frequentemente ".." = segredo). A chave composta de
  // indicator_values é (indicator_id, region_code, period, category), por isso
  // sem dedupe aqui um "last-wins" descartaria o valor real em favor do nulo
  // (ex.: Funchal 2014 = 2936 na linha "Ilha da Madeira", ".." na linha
  // "Ilhas da Madeira e Porto Santo"). Preferimos sempre a observação não-nula.
  const byKey = new Map<string, IndicatorValue>();
  let lastYear: number | null = null;

  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r] ?? [];
    const distrito = (row[0] ?? "").toString().trim();
    const municipio = (row[1] ?? "").toString().trim();
    // Linha de dados precisa de pelo menos o município.
    if (!municipio) continue;

    const dims: Record<string, string> = { municipio };
    if (distrito) dims["distrito"] = distrito;

    for (const { idx, year } of yearCols) {
      const value = parseCrimeCount(row[idx]);
      if (lastYear === null || year > lastYear) lastYear = year;

      const key = `${municipio}|${year}`;
      const prev = byKey.get(key);
      // Mantém a primeira observação; só substitui se a anterior for nula e a
      // nova trouxer um valor real (preserva o número em vez do segredo).
      if (prev && (prev.value != null || value == null)) continue;

      byKey.set(key, {
        indicatorId: INDICATOR.id,
        regionCode: municipio,
        region: municipio,
        period: String(year),
        periodYear: year,
        category: "",
        value,
        dims,
      });
    }
  }

  const values = [...byKey.values()];
  const lastPeriod = lastYear != null ? String(lastYear) : null;
  return { indicator: { ...INDICATOR, lastPeriod }, values };
}
