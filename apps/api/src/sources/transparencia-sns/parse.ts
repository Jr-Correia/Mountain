/**
 * Mapeamento PURO (sem IO, sem rede) de registos do Portal Transparência SNS
 * (transparencia.sns.gov.pt — Opendatasoft v2.1) → { indicator, values }.
 *
 * Os registos chegam já planos (results[] da API ODS v2.1, ou records[].fields
 * normalizados pela camada `odsRecords` do cliente municipios-open, que reutilizamos).
 *
 * Cada dataset SNS expõe:
 *   - uma coluna de período/data (e.g. "tempo"="2014-01", "periodo"="2016-11-01",
 *     "data_de_celebracao_do_contrato"="2016-01-12");
 *   - uma coluna de valor numérico (e.g. "valor", "demora_media_antes_da_cirurgia",
 *     "execucao_acumulada_despesa_efectiva", "preco_contratual");
 *   - 0..N colunas de região/instituição (e.g. "instituicao", "regiao", "ars");
 *   - opcionalmente uma coluna de categoria (e.g. "indicador").
 *
 * Mapeia para o backbone indicators/indicator_values:
 *   indicator.id = "sns:<dataset>"
 *   region       = instituição/região (primeira regionCol não-vazia) ou "Portugal"
 *   period       = data normalizada (YYYY | YYYY-MM)
 *   category     = categoryCol (se definida)
 *   dims         = restantes colunas (objectos aninhados serializados em JSON)
 *
 * 100% pura — sem efeitos laterais, testável isoladamente.
 */

import type { Indicator, IndicatorValue } from "../../domain/indicator";
import { parseNum } from "../../utils/parse-num";

// ── Configuração por dataset ──────────────────────────────────────────────────

export interface SnsDatasetCfg {
  /** dataset_id no portal ODS (vai para indicator.id = "sns:<dataset>") */
  dataset: string;

  /** Nome legível do indicador */
  name: string;

  /** Coluna com o valor numérico principal */
  valueCol: string;

  /** Coluna com o período/data (e.g. "tempo", "periodo", "data_de_celebracao_do_contrato") */
  periodCol: string;

  /**
   * Colunas candidatas a região/instituição, por ordem de preferência.
   * A primeira não-vazia é usada como `region`/`regionCode`.
   * Vazio/ausente → dataset nacional (region "Portugal", regionCode "PT").
   */
  regionCols?: string[];

  /** Coluna opcional para category (rubrica, indicador, tipo, …) */
  categoryCol?: string;

  theme: string;
  unit: string;
  /** "mensal" | "trimestral" | "anual" | "diária" — default "mensal" */
  periodicity?: string;
  /** geoLevel do indicador — default "instituição" (ou "país" se sem regionCols) */
  geoLevel?: string;
}

export interface MappedSnsDataset {
  indicator: Indicator;
  values: IndicatorValue[];
}

const SOURCE_URL_BASE = "https://transparencia.sns.gov.pt/explore/dataset";

// ── utilitários ───────────────────────────────────────────────────────────────

/**
 * Normaliza um período/data SNS para a forma canónica:
 *   "2016-11-01" → "2016-11"   (dia colapsado: a granularidade SNS é mensal)
 *   "2014-01"    → "2014-01"
 *   "2014"       → "2014"
 *   "2016-01-12" (contrato, granularidade diária) → "2016-01-12"  (preserva dia
 *      quando o dataset é de eventos, controlado por `keepDay`)
 */
function normalizePeriod(raw: string, keepDay: boolean): string | null {
  const s = raw.trim();
  if (!s) return null;
  // YYYY-MM-DD
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return keepDay ? `${m[1]}-${m[2]}-${m[3]}` : `${m[1]}-${m[2]}`;
  // YYYY-MM
  m = /^(\d{4})-(\d{2})$/.exec(s);
  if (m) return `${m[1]}-${m[2]}`;
  // YYYY (eventualmente YYYYMM etc — capturar só o ano)
  m = /^(\d{4})/.exec(s);
  if (m) return m[1]!;
  return null;
}

function yearOfPeriod(period: string): number | null {
  const m = /(\d{4})/.exec(period);
  return m ? Number(m[1]) : null;
}

/** Converte um valor de célula em string para dims, serializando objectos. */
function dimString(val: unknown): string {
  if (val == null) return "";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

// ── mapeador principal ─────────────────────────────────────────────────────────

/**
 * Recebe `records` (array de objectos planos — chaves = nomes das colunas do dataset
 * SNS) e `cfg`. Devolve { indicator, values } pronto para upsert.
 *
 * Pura — sem rede, sem BD.
 */
export function mapSnsRecords(
  records: Record<string, unknown>[],
  cfg: SnsDatasetCfg,
): MappedSnsDataset {
  const id = `sns:${cfg.dataset}`;
  const regionCols = cfg.regionCols ?? [];
  const national = regionCols.length === 0;
  // Datasets de eventos (contratos) preservam o dia; restantes colapsam para mês.
  const keepDay = cfg.periodicity === "diária";

  const indicator: Indicator = {
    id,
    source: "SNS",
    code: cfg.dataset,
    name: cfg.name,
    theme: cfg.theme,
    unit: cfg.unit,
    geoLevel: cfg.geoLevel ?? (national ? "país" : "instituição"),
    periodicity: cfg.periodicity ?? "mensal",
    sourceUrl: `${SOURCE_URL_BASE}/${cfg.dataset}`,
    lastPeriod: null,
  };

  const values: IndicatorValue[] = [];
  let lastPeriod: string | null = null;

  for (const row of records) {
    // Período
    const rawPeriod = row[cfg.periodCol];
    if (rawPeriod == null) continue;
    const period = normalizePeriod(String(rawPeriod), keepDay);
    if (!period) continue;

    // Região / instituição: primeira regionCol não-vazia
    let region: string | null = null;
    for (const col of regionCols) {
      const v = row[col];
      if (v != null && String(v).trim() !== "") {
        region = String(v).trim();
        break;
      }
    }
    const regionCode = national ? "PT" : (region ?? "");
    const regionName = national ? "Portugal" : region;

    // Categoria
    const category =
      cfg.categoryCol != null && row[cfg.categoryCol] != null
        ? String(row[cfg.categoryCol]).trim()
        : "";

    // Valor
    const value = parseNum(row[cfg.valueCol]);

    // Dims: todas as colunas que não são valueCol/periodCol/categoryCol/regionCols
    const consumed = new Set<string>([cfg.periodCol, cfg.valueCol]);
    if (cfg.categoryCol) consumed.add(cfg.categoryCol);
    for (const col of regionCols) consumed.add(col);

    const dims: Record<string, string> = {};
    for (const [key, val] of Object.entries(row)) {
      if (consumed.has(key)) continue;
      if (val == null) continue;
      dims[key] = dimString(val);
    }

    if (lastPeriod === null || period > lastPeriod) lastPeriod = period;

    values.push({
      indicatorId: id,
      regionCode,
      region: regionName,
      period,
      periodYear: yearOfPeriod(period),
      category,
      value,
      dims: Object.keys(dims).length > 0 ? dims : null,
    });
  }

  indicator.lastPeriod = lastPeriod;
  return { indicator, values };
}
