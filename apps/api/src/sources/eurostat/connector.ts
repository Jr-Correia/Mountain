// Conector Eurostat — JSON-stat 2.0 → Indicator + IndicatorValues
// Fonte: https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/{dataset}?format=JSON
//
// APENAS leitura/ingestão. Não toca em nenhum outro módulo além de repo/indicators.

import { upsertIndicator, upsertIndicatorValues, parseNum, yearOf } from "../../repo/indicators";
import type { Indicator, IndicatorValue } from "../../domain/indicator";

// ── tipos internos ──────────────────────────────────────────────────────────

interface EurostatDimCategory {
  index: Record<string, number>; // código → posição ordinal
  label: Record<string, string>; // código → rótulo legível
}

interface EurostatDim {
  label?: string;
  category: EurostatDimCategory;
}

interface EurostatJson {
  label?: string;
  value: Record<string, number | null>; // flatIndex (string) → valor
  id: string[];                         // nomes das dimensões em ordem
  size: number[];                       // tamanho de cada dimensão
  dimension: Record<string, EurostatDim>;
  extension?: { id?: string; [k: string]: unknown };
  updated?: string;
}

// ── parser JSON-stat (pura, sem efeitos laterais) ───────────────────────────

export interface MapResult {
  indicator: Indicator;
  values: IndicatorValue[];
}

/**
 * Mapeia uma resposta JSON-stat 2.0 do Eurostat para {indicator, values}.
 *
 * @param json     resposta bruta do endpoint
 * @param meta     metadados que o caller injeta: dataset (código), theme, unit opcional
 */
export function mapEurostatDataset(
  json: EurostatJson,
  meta: { dataset: string; theme: string; unit?: string },
): MapResult {
  const { id: dims, size, dimension, value } = json;

  // Índice invertido: dimensão → (posição ordinal → código string)
  const ordinalToCode: Map<string, Map<number, string>> = new Map();
  for (const dim of dims) {
    const cat = dimension[dim]?.category ?? { index: {}, label: {} };
    const inv = new Map<number, string>();
    for (const [code, ord] of Object.entries(cat.index)) {
      inv.set(ord, code);
    }
    ordinalToCode.set(dim, inv);
  }

  // Strides row-major: stride[i] = produto de size[i+1..n-1]
  const strides: number[] = new Array(dims.length).fill(1);
  for (let i = dims.length - 2; i >= 0; i--) {
    strides[i] = strides[i + 1] * size[i + 1];
  }

  // Identificar qual dimensão é "time" e qual é "geo"
  const timeIdx = dims.findIndex((d) => d === "time");
  const geoIdx  = dims.findIndex((d) => d === "geo");

  // Dimensões "extra" (todas exceto time, geo, e as que têm size=1 — freq, unit)
  // Geram o campo `category`.
  const extraIdxs: number[] = dims.reduce<number[]>((acc, _d, i) => {
    if (i !== timeIdx && i !== geoIdx && size[i] > 1) acc.push(i);
    return acc;
  }, []);

  // Unidade: preferir meta, depois label da dimensão "unit" se existir
  let unit = meta.unit ?? null;
  if (!unit) {
    const unitDim = dimension["unit"];
    if (unitDim) {
      const firstCode = Object.keys(unitDim.category.label)[0];
      unit = firstCode ? (unitDim.category.label[firstCode] ?? firstCode) : null;
    }
  }

  // lastPeriod: maior chave lexicográfica das labels de time
  const timeCat = dimension["time"]?.category ?? { index: {}, label: {} };
  const periods = Object.keys(timeCat.label);
  const lastPeriod = periods.length > 0 ? [...periods].sort().at(-1)! : null;

  const code = json.extension?.id ?? meta.dataset;

  const indicator: Indicator = {
    id: `eurostat:${meta.dataset}`,
    source: "Eurostat",
    code,
    name: json.label ?? meta.dataset,
    theme: meta.theme,
    unit,
    geoLevel: "país",
    periodicity: "anual",
    sourceUrl: `https://ec.europa.eu/eurostat/databrowser/view/${meta.dataset}`,
    lastPeriod,
    meta: { updated: json.updated ?? null },
  };

  // Descodificar cada observação do mapa value
  const values: IndicatorValue[] = [];
  const totalCells = size.reduce((a, b) => a * b, 1);

  for (const [flatStr, rawVal] of Object.entries(value)) {
    const flat = Number(flatStr);
    if (!Number.isFinite(flat) || flat < 0 || flat >= totalCells) continue;

    // Descodificar coordenadas
    const coords: number[] = new Array(dims.length);
    let rem = flat;
    for (let i = 0; i < dims.length; i++) {
      coords[i] = Math.floor(rem / strides[i]);
      rem = rem % strides[i];
    }

    // Obter códigos para cada dimensão
    const dimCodes: string[] = dims.map((dim, i) => ordinalToCode.get(dim)?.get(coords[i]) ?? "");

    // period e region
    const periodCode = timeIdx >= 0 ? dimCodes[timeIdx] : "";
    const period     = timeCat.label[periodCode] ?? periodCode;

    const geoDim    = dimension["geo"]?.category ?? { index: {}, label: {} };
    const geoCode   = geoIdx >= 0 ? dimCodes[geoIdx] : "";
    const geoLabel  = geoDim.label[geoCode] ?? geoCode;

    // category: concatenar códigos das dimensões extra com size>1
    const category = extraIdxs.map((i) => dimCodes[i]).filter(Boolean).join("|");

    values.push({
      indicatorId: `eurostat:${meta.dataset}`,
      regionCode:  geoCode,
      region:      geoLabel || null,
      period,
      periodYear:  yearOf(period),
      category,
      value:       parseNum(rawVal),
    });
  }

  return { indicator, values };
}

// ── lista curada de datasets (todos validados ao vivo) ──────────────────────

interface DatasetEntry {
  dataset: string;
  theme: string;
  unit?: string;
  params: Record<string, string>; // query params adicionais além de format=JSON&geo=PT
}

const BASE = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data";

export const EUROSTAT_DATASETS: DatasetEntry[] = [
  // população total em 1 de janeiro
  {
    dataset: "demo_pjan",
    theme: "população",
    unit: "Pessoas",
    params: { sex: "T", age: "TOTAL" },
  },
  // PIB e componentes (preços correntes, M€)
  {
    dataset: "nama_10_gdp",
    theme: "economia",
    unit: "M€ (preços correntes)",
    params: { unit: "CP_MEUR", na_item: "B1GQ" },
  },
  // taxa de desemprego anual (15-74 anos, total sexos)
  {
    dataset: "une_rt_a",
    theme: "trabalho",
    unit: "% população ativa",
    params: { sex: "T", age: "Y15-74", unit: "PC_ACT" },
  },
  // dívida pública bruta (% PIB)
  {
    dataset: "gov_10dd_edpt1",
    theme: "finanças públicas",
    unit: "% PIB",
    params: { sector: "S13", unit: "PC_GDP", na_item: "GD" },
  },
  // inflação HICP — variação anual média, total
  {
    dataset: "prc_hicp_aind",
    theme: "economia",
    unit: "% variação anual",
    params: { unit: "RCH_A_AVG", coicop: "CP00" },
  },
  // esperança de vida ao nascer (total sexos)
  {
    dataset: "demo_mlexpec",
    theme: "saúde",
    unit: "Anos",
    params: { sex: "T", age: "Y_LT1" },
  },
  // taxa de crescimento real do PIB (volume)
  {
    dataset: "tec00115",
    theme: "economia",
    unit: "% variação anual",
    params: {},
  },

  // ── NOVOS — validados ao vivo em 2026-06-02 ────────────────────────────────

  // coeficiente de Gini (desigualdade de rendimento, 0-100)
  {
    dataset: "ilc_di12",
    theme: "pobreza",
    unit: "Índice Gini",
    params: { age: "TOTAL" },
  },
  // taxa de risco de pobreza (limiar 60 % mediana, total sexos/idades)
  {
    dataset: "ilc_li02",
    theme: "pobreza",
    unit: "% população",
    params: { unit: "PC", age: "TOTAL", sex: "T" },
  },
  // taxa de privação material grave (total sexos/idades)
  {
    dataset: "ilc_mddd11",
    theme: "pobreza",
    unit: "% população",
    params: { unit: "PC", sex: "T", age: "TOTAL" },
  },
  // despesa em I&D (% PIB, todos os sectores)
  {
    dataset: "rd_e_gerdtot",
    theme: "ciência",
    unit: "% PIB",
    params: { unit: "PC_GDP", sectperf: "TOTAL" },
  },
  // utilizadores de Internet (% indivíduos, total)
  {
    dataset: "isoc_ci_ifp_iu",
    theme: "digital",
    unit: "% indivíduos",
    params: { unit: "PC_IND", ind_type: "IND_TOTAL" },
  },
  // compras online nos últimos 12 meses (% indivíduos)
  {
    dataset: "isoc_ec_ibuy",
    theme: "digital",
    unit: "% indivíduos",
    params: { unit: "PC_IND", ind_type: "IND_TOTAL", indic_is: "I_BUY3" },
  },
  // emissões GEE totais excl. MEMO (kt CO₂ eq., sector total)
  {
    dataset: "env_air_gge",
    theme: "ambiente",
    unit: "kt CO₂ eq.",
    params: { airpol: "GHG", unit: "THS_T", src_crf: "TOTXMEMO" },
  },
  // resíduos urbanos gerados per capita
  {
    dataset: "env_wasmun",
    theme: "ambiente",
    unit: "kg/habitante",
    params: { unit: "KG_HAB", wst_oper: "GEN" },
  },
  // camas hospitalares per capita (total)
  {
    dataset: "hlth_rs_bdsrg",
    theme: "saúde",
    unit: "por 100 000 hab.",
    params: { unit: "P_HTHAB", facility: "HBEDT" },
  },
  // estudantes no ensino superior (total sexos, nível 5-8 ISCED)
  {
    dataset: "educ_uoe_enrt01",
    theme: "educação",
    unit: "Nº estudantes",
    params: { isced11: "ED5-8", sex: "T", worktime: "TOTAL", sector: "TOT_SEC" },
  },
  // diplomados do ensino superior (total sexos, campo TOTAL)
  {
    dataset: "educ_uoe_grad02",
    theme: "educação",
    unit: "Nº diplomados",
    params: { isced11: "ED5-8", sex: "T", iscedf13: "TOTAL" },
  },
  // suspeitos de crimes por cidadania (total, nº absoluto)
  {
    dataset: "crim_just_ctz",
    theme: "justiça",
    unit: "Nº suspeitos",
    params: { leg_stat: "PER_SUSP", citizen: "TOTAL", unit: "NR" },
  },
  // infrações registadas pela polícia — ofensas contra pessoas (por 100 000 hab.)
  {
    dataset: "crim_off_cat",
    theme: "justiça",
    unit: "por 100 000 hab.",
    params: { iccs: "ICCS0101", unit: "P_HTHAB" },
  },
  // dormidas em estabelecimentos turísticos (total residentes + não-residentes, anual)
  {
    dataset: "tour_occ_ninat",
    theme: "turismo",
    unit: "Nº dormidas",
    params: { unit: "NR", nace_r2: "I551-I553", c_resid: "TOTAL" },
  },
  // índice de preços da habitação deflacionado (base 2015=100)
  {
    dataset: "tipsho10",
    theme: "habitação",
    unit: "Índice (2015=100)",
    params: { unit: "I15_A_AVG" },
  },
];

// ── ingestão ────────────────────────────────────────────────────────────────

/**
 * Itera a lista curada, faz fetch a cada dataset, mapeia e persiste.
 * Tolera falhas por dataset — regista o erro e continua.
 */
export async function ingestEurostat(): Promise<{ indicators: number; values: number }> {
  let totalIndicators = 0;
  let totalValues = 0;

  for (const entry of EUROSTAT_DATASETS) {
    try {
      const qs = new URLSearchParams({ format: "JSON", geo: "PT", ...entry.params });
      const url = `${BASE}/${entry.dataset}?${qs}`;
      const res = await fetch(url);

      if (!res.ok) {
        console.warn(`[eurostat] ${entry.dataset}: HTTP ${res.status} — ignorado`);
        continue;
      }

      const json = (await res.json()) as EurostatJson;

      if (!json.value || typeof json.value !== "object") {
        console.warn(`[eurostat] ${entry.dataset}: resposta sem campo 'value' — ignorado`);
        continue;
      }

      if (Object.keys(json.value).length === 0) {
        console.warn(`[eurostat] ${entry.dataset}: zero observações — ignorado`);
        continue;
      }

      const { indicator, values } = mapEurostatDataset(json, {
        dataset: entry.dataset,
        theme: entry.theme,
        unit: entry.unit,
      });

      await upsertIndicator(indicator);
      const n = await upsertIndicatorValues(values);

      totalIndicators++;
      totalValues += n;
      console.log(`[eurostat] ${entry.dataset}: ${n} observações ingeridas`);
    } catch (err) {
      console.error(`[eurostat] ${entry.dataset}: erro —`, err);
    }
  }

  return { indicators: totalIndicators, values: totalValues };
}
