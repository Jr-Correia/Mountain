/**
 * Conector INE (Instituto Nacional de Estatística)
 * API: https://www.ine.pt/ine/json_indicador/pindica.jsp?op=2&varcd={CODE}&lang=PT
 *
 * Produz Indicator + IndicatorValue[] via mapIneIndicator (pura, testável)
 * e ingestINE() que itera a lista curada, faz fetch e faz upsert.
 */

import type { Indicator, IndicatorValue } from "../../domain/indicator";
import {
  parseNum,
  upsertIndicator,
  upsertIndicatorValues,
} from "../../repo/indicators";

// ── lista curada (validada ao vivo em 2026-06-02) ────────────────────────────

interface IneEntry {
  varcd: string;
  theme: string;
  unit: string;
}

export const INE_INDICATORS: IneEntry[] = [
  // Justiça / segurança
  { varcd: "0008074", theme: "justiça", unit: "‰" },           // Taxa de criminalidade por município e categoria de crime
  { varcd: "0008073", theme: "justiça", unit: "N.º" },         // Crimes registados por município e categoria

  // Finanças públicas autárquicas (despesas das câmaras municipais)
  { varcd: "0008057", theme: "finanças públicas", unit: "€" },  // Despesas em património cultural – câmaras municipais

  // Crédito / economia
  { varcd: "0001459", theme: "economia", unit: "€" },           // Crédito hipotecário concedido por município e tipo de credor

  // Investigação & desenvolvimento
  { varcd: "0008080", theme: "ciência", unit: "€" },            // Despesa em I&D das instituições por município e setor

  // Educação
  { varcd: "0011327", theme: "educação", unit: "%" },           // Taxa de escolaridade de ensino superior por NUTS

  // Comércio externo
  { varcd: "0008076", theme: "economia", unit: "€" },           // Exportações de bens por NUTS
  { varcd: "0008075", theme: "economia", unit: "€" },           // Importações de bens por NUTS

  // Habitação / mercado imobiliário
  { varcd: "0008065", theme: "habitação", unit: "N.º" },        // Edifícios licenciados por NUTS e tipo de obra
  { varcd: "0008066", theme: "habitação", unit: "N.º" },        // Fogos licenciados em construções novas para habitação por NUTS
  { varcd: "0011332", theme: "habitação", unit: "N.º" },        // Transações de alojamentos familiares (número) por NUTS
  { varcd: "0011333", theme: "habitação", unit: "€" },          // Transações de alojamentos familiares (valor) por NUTS

  // Saúde
  { varcd: "0008110", theme: "saúde", unit: "N.º" },            // Hospitais por município e modalidade
  { varcd: "0008113", theme: "saúde", unit: "N.º" },            // Internamentos nos hospitais públicos por município
  { varcd: "0008119", theme: "saúde", unit: "N.º" },            // Atendimentos em urgência hospitalar por município
  { varcd: "0008198", theme: "saúde", unit: "N.º" },            // Enfermeiros por local de trabalho (NUTS)

  // Ambiente / energia
  { varcd: "0008222", theme: "ambiente", unit: "kWh" },         // Consumo de energia eléctrica por NUTS e tipo de consumidor
  { varcd: "0008228", theme: "ambiente", unit: "kWh/hab." },    // Consumo de energia eléctrica por habitante por NUTS
  { varcd: "0008231", theme: "ambiente", unit: "N.º" },         // Bombeiros por NUTS

  // População / demografía
  { varcd: "0008235", theme: "população", unit: "N.º" },        // Óbitos por município e sexo
  { varcd: "0010004", theme: "população", unit: "‰" },          // Taxa de mortalidade por 100 000 hab. por NUTS e causa

  // Trabalho / emprego
  { varcd: "0011310", theme: "trabalho", unit: "%" },           // Taxa de emprego da população 20-64 anos por NUTS
  { varcd: "0011226", theme: "trabalho", unit: "N.º" },         // População desempregada por NUTS

  // Educação (complementar)
  { varcd: "0001452", theme: "educação", unit: "%" },           // Taxa de abandono precoce de educação e formação por sexo

  // Finanças autárquicas — câmaras municipais (validado ao vivo 2026-06-04)
  { varcd: "0013901", theme: "finanças públicas", unit: "%" },  // Relação receitas/despesas correntes operações não financeiras das câmaras municipais
  { varcd: "0013899", theme: "finanças públicas", unit: "€/hab." }, // Receitas das operações não financeiras das câmaras municipais por habitante
  { varcd: "0009156", theme: "finanças públicas", unit: "€/hab." }, // Dívida das câmaras municipais por habitante
  { varcd: "0009482", theme: "finanças públicas", unit: "€" },  // Dívida (€) das câmaras municipais por natureza da dívida
  { varcd: "0013903", theme: "finanças públicas", unit: "%" },  // Proporção dos impostos nas receitas das operações não financeiras das câmaras municipais

  // Proteção social — RSI e desemprego (validado ao vivo 2026-06-04)
  { varcd: "0013418", theme: "proteção social", unit: "N.º" },  // Beneficiários do rendimento social de inserção (N.º) por sexo
  { varcd: "0008339", theme: "proteção social", unit: "‰" },    // Beneficiários do RSI por 1000 habitantes em idade ativa
  { varcd: "0013421", theme: "proteção social", unit: "€" },    // Valor processado do rendimento social de inserção da seg. social
  { varcd: "0013383", theme: "proteção social", unit: "N.º" },  // Beneficiários de subsídios de desemprego da seg. social (N.º) por sexo
];

// ── inferência de geoLevel pelo comprimento do geocod ────────────────────────

function geoLevelOf(geocod: string): string {
  const c = geocod.trim();
  if (c === "PT" || c === "1" || c === "0") return "país";
  if (c.length === 1 || c.length === 2) return "nuts2";
  if (c.length === 3 || c.length === 4) return "nuts3";
  if (c.length >= 5) return "município";
  return "outro";
}

// ── mapeamento puro (testável sem rede) ──────────────────────────────────────

export interface MappedIndicator {
  indicator: Indicator;
  values: IndicatorValue[];
}

/**
 * Recebe o array JSON cru da API INE (op=2) e um IneEntry com metadados curados.
 * Devolve { indicator, values } prontos para upsert.
 * Pura — sem efeitos laterais, sem rede.
 */
export function mapIneIndicator(json: unknown[], entry: IneEntry): MappedIndicator {
  const raw = json[0] as Record<string, unknown>;

  const code = String(raw["IndicadorCod"] ?? entry.varcd);
  const name = String(raw["IndicadorDsg"] ?? "");
  const sourceUrl = raw["MetaInfUrl"] != null ? String(raw["MetaInfUrl"]) : null;
  const lastPeriod = raw["UltimoPref"] != null ? String(raw["UltimoPref"]) : null;

  const indicator: Indicator = {
    id: `ine:${code}`,
    source: "INE",
    code,
    name,
    theme: entry.theme,
    unit: entry.unit,
    geoLevel: null,   // determinado pelo primeiro ponto abaixo
    periodicity: "anual",
    sourceUrl,
    lastPeriod,
  };

  const dados = (raw["Dados"] ?? {}) as Record<string, unknown[]>;
  const values: IndicatorValue[] = [];
  let geoLevelSample: string | null = null;

  for (const [year, pontos] of Object.entries(dados)) {
    const periodYear = /(\d{4})/.exec(year)?.[1] ? Number(/(\d{4})/.exec(year)![1]) : null;

    for (const p of pontos as Record<string, unknown>[]) {
      const geocod = p["geocod"] != null ? String(p["geocod"]) : "";
      const geodsg = p["geodsg"] != null ? String(p["geodsg"]) : null;

      // categoria: preferir dim_3_t, depois dim_2_t, senão vazio
      const category =
        p["dim_3_t"] != null
          ? String(p["dim_3_t"])
          : p["dim_2_t"] != null
          ? String(p["dim_2_t"])
          : "";

      // Recolher TODAS as dimensões (dim_1, dim_1_t, dim_2, dim_2_t, …) — preservação máxima.
      const dims: Record<string, string> = {};
      for (const key of Object.keys(p)) {
        if (key.startsWith("dim")) {
          dims[key] = String(p[key]);
        }
      }

      const value = parseNum(p["valor"]);

      if (geoLevelSample === null && geocod) {
        geoLevelSample = geoLevelOf(geocod);
      }

      values.push({
        indicatorId: indicator.id,
        regionCode: geocod,
        region: geodsg,
        period: year,
        periodYear,
        category,
        value,
        dims: Object.keys(dims).length > 0 ? dims : null,
      });
    }
  }

  // Preencher geoLevel no indicador com o que observámos nos dados
  indicator.geoLevel = geoLevelSample;

  return { indicator, values };
}

// ── ingestão (com rede, tolerante a falhas individuais) ──────────────────────

const INE_BASE =
  "https://www.ine.pt/ine/json_indicador/pindica.jsp?op=2&lang=PT&varcd=";

/**
 * Deriva unidade a partir do título do indicador quando não está no entry.
 * Procura parênteses no fim do título: "(N.º)", "(%)", "(€)", "(‰)", etc.
 * Devolve null se não conseguir derivar.
 */
export function deriveUnit(title: string): string | null {
  // Procura o último grupo entre parênteses no título
  const m = /\(([^)]+)\)\s*$/.exec(title.trim());
  if (!m) return null;
  const candidate = m[1].trim();
  // Aceita apenas unidades razoáveis (curtas, sem espaços internos salvo "/ ")
  if (candidate.length > 20) return null;
  return candidate || null;
}

export interface IngestOneEntry {
  varcd: string;
  theme?: string;
  unit?: string;
}

/**
 * Faz fetch, valida, mapeia e faz upsert de UM indicador INE.
 * Devolve { values: number } com o número de linhas inseridas/actualizadas.
 * Lança exceção em caso de erro (o caller decide se ignora ou não).
 */
export async function ingestOneIne(
  entry: IngestOneEntry,
): Promise<{ values: number }> {
  const url = `${INE_BASE}${entry.varcd}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} para varcd ${entry.varcd}`);
  }

  const json = (await res.json()) as unknown[];

  // Validação mínima: array não-vazio com Dados
  if (
    !Array.isArray(json) ||
    json.length === 0 ||
    typeof json[0] !== "object" ||
    json[0] == null ||
    !("Dados" in (json[0] as object))
  ) {
    throw new Error(`Resposta inesperada para varcd ${entry.varcd}`);
  }

  // Se unit não foi fornecida, tentar derivar do título da resposta da API
  let unit = entry.unit;
  if (!unit) {
    const raw0 = json[0] as Record<string, unknown>;
    const apiTitle = raw0["IndicadorDsg"] != null ? String(raw0["IndicadorDsg"]) : "";
    unit = deriveUnit(apiTitle) ?? undefined;
  }

  const ineEntry: IneEntry = {
    varcd: entry.varcd,
    theme: entry.theme ?? "geral",
    unit: unit ?? "",
  };

  const { indicator, values } = mapIneIndicator(json, ineEntry);

  await upsertIndicator(indicator);
  const n = await upsertIndicatorValues(values);

  return { values: n };
}

/**
 * Itera INE_INDICATORS, faz fetch à API INE, valida, mapeia e faz upsert.
 * Erros num indicador individual são logged mas não interrompem os restantes.
 * Devolve { indicators, values } com as contagens totais inseridas/actualizadas.
 */
export async function ingestINE(): Promise<{ indicators: number; values: number }> {
  let totalIndicators = 0;
  let totalValues = 0;

  for (const entry of INE_INDICATORS) {
    try {
      const { values } = await ingestOneIne(entry);
      totalIndicators++;
      totalValues += values;
      console.log(`[INE] ${entry.varcd} OK — ${values} valores`);
    } catch (err) {
      console.warn(`[INE] ${entry.varcd} erro:`, err);
    }
  }

  return { indicators: totalIndicators, values: totalValues };
}
