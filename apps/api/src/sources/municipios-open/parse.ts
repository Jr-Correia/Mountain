/**
 * Mapeamento PURO (sem IO, sem rede) de registos municipais → { indicator, values }.
 *
 * Suporta registos provenientes de:
 *   - CKAN CSV download (já parseados por parseCsvRecords no client)
 *   - Opendatasoft v1 (records[].fields normalizados) ou v2 (results[])
 *
 * Configuração por dataset (`MuniDatasetCfg`) indica quais colunas mapear.
 */

import type { Indicator, IndicatorValue } from "../../domain/indicator";
import { parseNum } from "../../utils/parse-num";

// ── Configuração de dataset ──────────────────────────────────────────────────

export interface MuniDatasetCfg {
  /** Slug único para compor o indicator.id: "municipio:<muni>:<dataset-slug>" */
  muniSlug: string;
  datasetSlug: string;

  /** Nome legível do município (vai para indicator.source e regionCode) */
  muniName: string;

  /** Nome do indicador */
  indicatorName: string;

  /** Coluna com o valor numérico principal */
  valueCol: string;

  /**
   * Coluna com o período (ano, trimestre, …).
   * Se null, usa `fixedPeriod` — útil para datasets-snapshot sem coluna temporal.
   */
  periodCol: string | null;

  /** Período fixo usado quando `periodCol` é null (e.g. "2023") */
  fixedPeriod?: string;

  /** Coluna opcional para category (rubrica, área, tipo, …) */
  categoryCol?: string;

  theme: string;
  unit: string;
  periodicity?: string;
}

// ── Resultado do mapeamento ──────────────────────────────────────────────────

export interface MappedMuniDataset {
  indicator: Indicator;
  values: IndicatorValue[];
}

// ── Mapeamento puro ──────────────────────────────────────────────────────────

/**
 * Recebe `records` (array de objectos planos — chaves = nomes das colunas)
 * e `cfg` com a configuração do dataset.
 *
 * Devolve { indicator, values } pronto para upsert.
 * Puro — sem efeitos laterais, sem rede, testável isoladamente.
 */
export function mapMunicipioDataset(
  records: Record<string, unknown>[],
  cfg: MuniDatasetCfg,
): MappedMuniDataset {
  const id = `municipio:${cfg.muniSlug}:${cfg.datasetSlug}`;

  const indicator: Indicator = {
    id,
    source: `Município:${cfg.muniName}`,
    code: `${cfg.muniSlug}/${cfg.datasetSlug}`,
    name: cfg.indicatorName,
    theme: cfg.theme,
    unit: cfg.unit,
    geoLevel: "município",
    periodicity: cfg.periodicity ?? "anual",
    sourceUrl: null,
    lastPeriod: null,
  };

  const values: IndicatorValue[] = [];

  for (const row of records) {
    // Período
    const rawPeriod =
      cfg.periodCol != null
        ? row[cfg.periodCol] != null
          ? String(row[cfg.periodCol]).trim()
          : null
        : (cfg.fixedPeriod ?? null);

    if (!rawPeriod) continue; // sem período → ignorar linha

    // Valor numérico
    const value = parseNum(row[cfg.valueCol]);

    // Categoria
    const category =
      cfg.categoryCol != null && row[cfg.categoryCol] != null
        ? String(row[cfg.categoryCol]).trim()
        : "";

    // Extrair ano numérico do período
    const periodYearMatch = /(\d{4})/.exec(rawPeriod);
    const periodYear = periodYearMatch ? Number(periodYearMatch[1]) : null;

    // Dims: preservar todas as colunas restantes como dims
    const dims: Record<string, string> = {};
    for (const [key, val] of Object.entries(row)) {
      if (
        key !== cfg.valueCol &&
        key !== cfg.periodCol &&
        (cfg.categoryCol == null || key !== cfg.categoryCol) &&
        val != null
      ) {
        dims[key] = String(val);
      }
    }

    values.push({
      indicatorId: id,
      regionCode: cfg.muniName,
      region: cfg.muniName,
      period: rawPeriod,
      periodYear,
      category,
      value,
      dims: Object.keys(dims).length > 0 ? dims : null,
    });
  }

  // Preencher lastPeriod com o período mais recente observado
  if (values.length > 0) {
    const sortedPeriods = values
      .map((v) => v.period)
      .sort()
      .reverse();
    indicator.lastPeriod = sortedPeriods[0]!;
  }

  return { indicator, values };
}
