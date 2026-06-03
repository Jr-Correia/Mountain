// Conector BPstat (Banco de Portugal) — JSON-stat 2.0 → Indicator + IndicatorValues
//
// ──────────────────────────────────────────────────────────────────────────────
// DESCOBERTAS DA SONDAGEM (02-Jun-2026)
//
// BASE: https://bpstat.bportugal.pt/data/v1/
// OpenAPI: https://bpstat.bportugal.pt/data/docs/?format=openapi
//
// MODELO DE DADOS (diferente do Eurostat):
//   A API usa 3 níveis: Domínios → Datasets → Series (com IDs numéricos).
//   Não existe pesquisa de texto livre — é preciso navegar a hierarquia:
//     GET /domains/                      → lista de domínios (id, label, has_series)
//     GET /domains/{id}/datasets/        → coleção JSON-stat de datasets no domínio
//     GET /domains/{id}/datasets/{dsId}/ → dataset JSON-stat com observações
//     GET /series/?series_ids=123,456    → metadados de séries por ID
//
// FORMAT: JSON-stat 2.0 — igual ao Eurostat MAS com diferenças importantes:
//   - "value" é ARRAY (não objeto) quando filtrado por series_id:
//     SIZE = [n_dim1, n_dim2, ..., n_dates] — o último é sempre reference_date
//   - "status" é ARRAY paralelo a "value"
//   - dimension["reference_date"].category.index = { "0": "YYYY-MM-DD", ... }
//     ATENÇÃO: chave=POSIÇÃO, valor=código(data) — INVERSO do Eurostat. (Fonte de um bug.)
//   - As dimensões NÃO têm nomes semânticos fixos (não existe "geo" ou "time") —
//     a dimensão temporal chama-se sempre "reference_date"
//   - Território está na dimensão com role.geo (código numérico, label = "Portugal")
//   - Não há dimensão "geo" multi-valor nestas séries: é sempre território fixo PT
//
// SÉRIES VALIDADAS AO VIVO:
//   12562584 | SEP-PIB-Trim-Preços correntes-M€
//              domínio=31 ("Séries para a economia portuguesa - PIB e principais componentes")
//              dataset=8a9766347128321e0bd8a7806d8d2c02
//   12562568 | SEP-Consumo privado-Total-Trim-Preços correntes-M€   (mesmo dataset)
//   5739364  | Taxa de desemprego 16 a 74 anos-Estimativas mensais (vcs)
//              domínio=13, dataset=e1bc26e910f42ba278827b0ad804be2a
//   12586976 | Desemprego registado no final do período-Total-Mensal
//              domínio=13, dataset=b8cc662879c9f7b0f3faf89c7871fc38
//   12504589 | Taxas de juro diretoras do BCE - Operações principais de refinanciamento
//              domínio=22, dataset=471186a839daf97d9280419fc06c8579
//   12504591 | Taxas de juro diretoras do BCE - Facilidade permanente de depósito
//              (mesmo dataset)
//
// URL DE OBSERVAÇÕES:
//   GET /data/v1/domains/{domainId}/datasets/{datasetId}/
//       ?lang=PT&series_ids={seriesId}&obs_last_n=N
//
// ──────────────────────────────────────────────────────────────────────────────

import { upsertIndicator, upsertIndicatorValues, parseNum, yearOf } from "../../repo/indicators";
import type { Indicator, IndicatorValue } from "../../domain/indicator";

// ── tipos internos ─────────────────────────────────────────────────────────────

/** Categoria JSON-stat do BPstat — INVERTE a convenção do Eurostat (ver cabeçalho). */
interface BpstatDimCategory {
  /** posição(string) → código. Em reference_date, o código é a data "YYYY-MM-DD". */
  index: Record<string, string | number>;
  /** código → rótulo legível */
  label: Record<string, string>;
}

interface BpstatDim {
  label?: string;
  category: BpstatDimCategory;
}

/** Dataset JSON-stat devolvido pelo BPstat.
 *  Diferença do Eurostat: value é ARRAY (não objeto). */
export interface BpstatDataset {
  version?: string;
  class?: string;
  label?: string;
  source?: string;
  /** Nomes das dimensões em ordem row-major; inclui sempre "reference_date" */
  id: string[];
  size: number[];
  role?: { time?: string[]; metric?: string[]; geo?: string[] };
  value: (number | null)[];
  status?: (string | null)[];
  dimension: Record<string, BpstatDim>;
  extension?: {
    num_series?: number;
    obs_updated_at?: string;
    series?: Array<{ id: number; label: string; dimension_category: unknown[] }>;
    next_page?: string;
  };
}

/** Metadados da série que o caller injeta (não vêm no JSON-stat) */
export interface BpstatSeriesMeta {
  /** ID numérico da série no BPstat, ex. 12562584 */
  seriesId: number | string;
  /** ID do domínio, ex. 31 */
  domainId: number | string;
  /** ID hexadecimal do dataset, ex. "8a9766347128321e0bd8a7806d8d2c02" */
  datasetId: string;
  /** Nome legível para o indicador */
  name: string;
  /** Tema/pilar de análise */
  theme: string;
  /** Unidade opcional (sobrepõe o que vier da dimensão) */
  unit?: string;
}

// ── resultado do mapper ────────────────────────────────────────────────────────

export interface MapResult {
  indicator: Indicator;
  values: IndicatorValue[];
}

// ── parser JSON-stat BPstat (pura, sem efeitos laterais) ──────────────────────

/**
 * Mapeia uma resposta JSON-stat 2.0 do BPstat para {indicator, values}.
 *
 * O BPstat devolve value como ARRAY (não objeto). A dimensão temporal é
 * sempre "reference_date" com chaves no formato "YYYY-MM-DD".
 * As séries desta lista são todas de território PT fixo.
 *
 * @param dataset  resposta bruta do endpoint de observações
 * @param meta     metadados injetados pelo caller
 */
export function mapBpstatSeries(dataset: BpstatDataset, meta: BpstatSeriesMeta): MapResult {
  const { id: dims, size, dimension, value, role } = dataset;

  if (!Array.isArray(value)) {
    throw new Error(`BPstat série ${meta.seriesId}: campo 'value' não é array`);
  }

  // Strides row-major
  const strides: number[] = new Array(dims.length).fill(1);
  for (let i = dims.length - 2; i >= 0; i--) {
    strides[i] = strides[i + 1] * size[i + 1];
  }

  // ATENÇÃO: o BPstat INVERTE a convenção JSON-stat. Enquanto o Eurostat usa
  // category.index = { código: posição } (ex. {"2022":0}), o BPstat usa
  // category.index = { posição: código } (ex. reference_date → {"0":"1977-03-31","1":"1977-06-30"}).
  // Logo construímos posição→código lendo a CHAVE como posição e o VALOR como código.
  const ordinalToCode = new Map<string, Map<number, string>>();
  for (const dim of dims) {
    const idx = dimension[dim]?.category?.index ?? {};
    const inv = new Map<number, string>();
    for (const [posKey, code] of Object.entries(idx)) {
      inv.set(Number(posKey), String(code));
    }
    ordinalToCode.set(dim, inv);
  }

  // Identificar dimensão temporal (sempre "reference_date") e geográfica
  const timeIdx = dims.indexOf("reference_date");
  const geoKey  = role?.geo?.[0] ?? null;
  const geoIdx  = geoKey != null ? dims.indexOf(geoKey) : -1;

  // Dimensões "extra" (size > 1, exceto time e geo) → category string
  const extraIdxs: number[] = dims.reduce<number[]>((acc, _d, i) => {
    if (i !== timeIdx && i !== geoIdx && size[i] > 1) acc.push(i);
    return acc;
  }, []);

  // Unidade
  const unit = meta.unit ?? null;

  // Território: estas séries são todas nacionais (role.geo aponta a um único código PT).
  const geoCode = "PT";
  const geoLabel = "Portugal";

  // Periodicidade a partir dos labels de reference_date
  const timeCat    = dimension["reference_date"]?.category ?? { index: {}, label: {} };
  // Com a convenção do BPstat, os VALORES de index são as datas (códigos).
  const timeCodes  = Object.values(timeCat.index).map(String).sort();
  const lastPeriod = timeCodes.length > 0 ? timeCodes[timeCodes.length - 1] : null;

  // Inferir periodicidade pela distância entre datas
  let periodicity: string | null = null;
  if (timeCodes.length >= 2) {
    const a = new Date(timeCodes[0]).getTime();
    const b = new Date(timeCodes[1]).getTime();
    const diffDays = Math.round(Math.abs(b - a) / (1000 * 60 * 60 * 24));
    if (diffDays <= 10)        periodicity = "diária";
    else if (diffDays <= 35)   periodicity = "mensal";
    else if (diffDays <= 100)  periodicity = "trimestral";
    else if (diffDays <= 200)  periodicity = "semestral";
    else                        periodicity = "anual";
  }

  const indicator: Indicator = {
    id: `bpstat:${meta.seriesId}`,
    source: "BPstat",
    code: String(meta.seriesId),
    name: meta.name,
    theme: meta.theme,
    unit,
    geoLevel: "país",
    periodicity,
    sourceUrl: `https://bpstat.bportugal.pt/serie/${meta.seriesId}`,
    lastPeriod,
    meta: {
      domainId: meta.domainId,
      datasetId: meta.datasetId,
      obs_updated_at: dataset.extension?.obs_updated_at ?? null,
    },
  };

  // Descodificar observações do array value
  const values: IndicatorValue[] = [];
  const totalCells = size.reduce((a, b) => a * b, 1);

  for (let flat = 0; flat < totalCells; flat++) {
    const rawVal = value[flat] ?? null;

    // Descodificar coordenadas row-major
    const coords: number[] = new Array(dims.length);
    let rem = flat;
    for (let i = 0; i < dims.length; i++) {
      coords[i] = Math.floor(rem / strides[i]);
      rem = rem % strides[i];
    }

    const dimCodes: string[] = dims.map(
      (dim, i) => ordinalToCode.get(dim)?.get(coords[i]) ?? "",
    );

    // period: chave da dimensão reference_date (formato "YYYY-MM-DD")
    const period = timeIdx >= 0 ? dimCodes[timeIdx] : "";
    // Salta células sem data resolvida: o array `value` do BPstat traz por vezes 1
    // elemento a mais do que o índice de reference_date — sem isto, criava-se uma
    // observação fantasma com period="" (e valor duplicado) que poluía a série.
    if (!period) continue;

    // category: juntar dimensões extra com size > 1
    const category = extraIdxs.map((i) => dimCodes[i]).filter(Boolean).join("|");

    values.push({
      indicatorId: `bpstat:${meta.seriesId}`,
      regionCode: geoCode,
      region: geoLabel || "Portugal",
      period,
      periodYear: yearOf(period),
      category,
      value: parseNum(rawVal),
    });
  }

  return { indicator, values };
}

// ── lista curada de séries (6 originais + 8 novas, validadas ao vivo 02-Jun-2026) ───────────

interface SeriesEntry {
  seriesId: number;
  domainId: number;
  datasetId: string;
  name: string;
  theme: string;
  unit: string;
}

export const BPSTAT_SERIES: SeriesEntry[] = [
  // PIB Portugal — trimestral, preços correntes, M€ (série SEP)
  {
    seriesId: 12562584,
    domainId: 31,
    datasetId: "8a9766347128321e0bd8a7806d8d2c02",
    name: "PIB a preços correntes (M€) — trimestral",
    theme: "economia",
    unit: "Milhões de euros",
  },
  // Consumo privado — componente do PIB
  {
    seriesId: 12562568,
    domainId: 31,
    datasetId: "8a9766347128321e0bd8a7806d8d2c02",
    name: "Consumo privado a preços correntes (M€) — trimestral",
    theme: "economia",
    unit: "Milhões de euros",
  },
  // Taxa de desemprego 16-74 anos (estimativas mensais, corr. sazonalidade)
  {
    seriesId: 5739364,
    domainId: 13,
    datasetId: "e1bc26e910f42ba278827b0ad804be2a",
    name: "Taxa de desemprego 16-74 anos (estimativa mensal, VCS)",
    theme: "trabalho",
    unit: "% população ativa",
  },
  // Desemprego registado total (mensal, IEFP)
  {
    seriesId: 12586976,
    domainId: 13,
    datasetId: "b8cc662879c9f7b0f3faf89c7871fc38",
    name: "Desemprego registado no final do período — total (mensal)",
    theme: "trabalho",
    unit: "Número de desempregados",
  },
  // Taxa de juro diretora BCE — operações principais de refinanciamento
  {
    seriesId: 12504589,
    domainId: 22,
    datasetId: "471186a839daf97d9280419fc06c8579",
    name: "Taxa de juro BCE — operações principais de refinanciamento (MRO)",
    theme: "finanças",
    unit: "Percentagem",
  },
  // Taxa de juro BCE — facilidade permanente de depósito
  {
    seriesId: 12504591,
    domainId: 22,
    datasetId: "471186a839daf97d9280419fc06c8579",
    name: "Taxa de juro BCE — facilidade permanente de depósito",
    theme: "finanças",
    unit: "Percentagem",
  },

  // ── novas séries adicionadas em 02-Jun-2026 ────────────────────────────────

  // Dívida pública PT % PIB — trimestral
  // domínio=28, dataset=f4eb37c104671b320d17e4a31477844a
  {
    seriesId: 87282,
    domainId: 28,
    datasetId: "f4eb37c104671b320d17e4a31477844a",
    name: "Dívida pública de Portugal em % do PIB — trimestral",
    theme: "finanças públicas",
    unit: "% do PIB",
  },

  // Saldo das administrações públicas (défice/excedente) em % PIB — anual
  // domínio=172 (Contas não financeiras das administrações públicas), dataset=55ead419...
  {
    seriesId: 12645509,
    domainId: 172,
    datasetId: "55ead4192827e5e6e356bf0246b83467",
    name: "Saldo das administrações públicas (défice/excedente) — anual",
    theme: "finanças públicas",
    unit: "Milhões de euros",
  },

  // Saldo das administrações públicas — trimestral
  // domínio=172, dataset=55ead419... (mesma série, periodicidade trimestral)
  {
    seriesId: 12645510,
    domainId: 172,
    datasetId: "55ead4192827e5e6e356bf0246b83467",
    name: "Saldo das administrações públicas (défice/excedente) — trimestral",
    theme: "finanças públicas",
    unit: "Milhões de euros",
  },

  // Balança corrente: saldo corrigido de sazonalidade e calendário — mensal
  // domínio=3 (Balança de pagamentos), dataset=4c4e01bc...
  {
    seriesId: 12512877,
    domainId: 3,
    datasetId: "4c4e01bce4a325307e95143e099a1a50",
    name: "Balança corrente: saldo (corrigido sazonalidade) — mensal",
    theme: "economia",
    unit: "Milhões de euros",
  },

  // Exportações de viagens e turismo corrigidas de sazonalidade — mensal
  // domínio=3, dataset=4c4e01bc...
  {
    seriesId: 12511581,
    domainId: 3,
    datasetId: "4c4e01bce4a325307e95143e099a1a50",
    name: "Exportações de viagens e turismo (corrigido sazonalidade) — mensal",
    theme: "economia",
    unit: "Milhões de euros",
  },

  // Património total dos particulares (financeiro + não financeiro) — anual
  // domínio=32 (Séries para a economia portuguesa - Património dos particulares), dataset=228747b5...
  {
    seriesId: 12561032,
    domainId: 32,
    datasetId: "228747b58996ea7eb475aef69800cfb1",
    name: "Património total dos particulares — anual",
    theme: "economia",
    unit: "Milhões de euros",
  },

  // Passivos totais dos particulares (empréstimos) — anual
  // domínio=32, dataset=228747b5...
  {
    seriesId: 12561028,
    domainId: 32,
    datasetId: "228747b58996ea7eb475aef69800cfb1",
    name: "Passivos dos particulares — total (empréstimos) — anual",
    theme: "economia",
    unit: "Milhões de euros",
  },

  // Rácio de empréstimos non-performing (NPL) do sistema bancário — trimestral
  // domínio=59 (Indicadores de estabilidade financeira), dataset=b8cc6628...
  {
    seriesId: 12504544,
    domainId: 59,
    datasetId: "b8cc662879c9f7b0f3faf89c7871fc38",
    name: "Rácio de empréstimos non-performing (NPL) — sistema bancário",
    theme: "finanças públicas",
    unit: "Percentagem",
  },
];

// ── ingestão ──────────────────────────────────────────────────────────────────

const BASE = "https://bpstat.bportugal.pt/data/v1";

/**
 * Itera a lista curada BPSTAT_SERIES, faz fetch a cada série,
 * mapeia com mapBpstatSeries e persiste via upsert.
 * Tolera falhas por série — regista o erro e continua.
 */
export async function ingestBpstat(): Promise<{ indicators: number; values: number }> {
  let totalIndicators = 0;
  let totalValues = 0;

  for (const entry of BPSTAT_SERIES) {
    try {
      const url =
        `${BASE}/domains/${entry.domainId}/datasets/${entry.datasetId}/` +
        `?lang=PT&series_ids=${entry.seriesId}`;

      const res = await fetch(url);
      if (!res.ok) {
        console.warn(`[bpstat] série ${entry.seriesId}: HTTP ${res.status} — ignorado`);
        continue;
      }

      const json = (await res.json()) as BpstatDataset;

      if (!Array.isArray(json.value)) {
        console.warn(`[bpstat] série ${entry.seriesId}: 'value' não é array — ignorado`);
        continue;
      }
      if (json.value.length === 0) {
        console.warn(`[bpstat] série ${entry.seriesId}: zero observações — ignorado`);
        continue;
      }

      const meta: BpstatSeriesMeta = {
        seriesId: entry.seriesId,
        domainId: entry.domainId,
        datasetId: entry.datasetId,
        name: entry.name,
        theme: entry.theme,
        unit: entry.unit,
      };

      const { indicator, values } = mapBpstatSeries(json, meta);

      await upsertIndicator(indicator);
      const n = await upsertIndicatorValues(values);

      totalIndicators++;
      totalValues += n;
      console.log(`[bpstat] série ${entry.seriesId} (${entry.name}): ${n} observações`);
    } catch (err) {
      console.error(`[bpstat] série ${entry.seriesId}: erro —`, err);
    }
  }

  return { indicators: totalIndicators, values: totalValues };
}
