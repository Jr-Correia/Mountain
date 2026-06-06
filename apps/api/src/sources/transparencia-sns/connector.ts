/**
 * Conector Portal Transparência SNS (transparencia.sns.gov.pt — Opendatasoft v2.1).
 *
 * 144 datasets de saúde pública portuguesa: execução orçamental do SNS
 * ("Conta do SNS"), tempos de espera, atividade hospitalar, contratos por NIF, etc.
 *
 * Reutiliza a cadeia Opendatasoft já existente:
 *   - `odsRecords(baseUrl, dataset, rows)` de sources/municipios-open/client.ts
 *     (tenta ODS v2.1 `/api/explore/v2.1/catalog/datasets/<id>/records`, fallback v1);
 *   - `archiveRaw` para snapshot do download cru;
 *   - `upsertIndicator` / `upsertIndicatorValues` (backbone indicators/indicator_values);
 *   - `mapSnsRecords` (mapeador puro).
 *
 * `SNS_DATASETS`: lista curada, validada ao vivo em 2026-06-05 via catalog API.
 * Cada entrada escolhe um valueCol numérico, um periodCol (data) e, quando existe,
 * regionCols (instituição/região/ARS) + categoryCol.
 *
 * Erros por dataset são capturados isoladamente (não interrompem os restantes).
 */

import type { SnsDatasetCfg } from "./parse";
import { mapSnsRecords } from "./parse";
import { odsRecords } from "../municipios-open/client";
import { archiveRaw } from "../../repo/source-files";
import { upsertIndicator, upsertIndicatorValues } from "../../repo/indicators";

export const SNS_BASE_URL = "https://transparencia.sns.gov.pt";

/** Nº máximo de registos a puxar por dataset (ODS aceita até 10000 em v2.1; usamos 10000). */
export const SNS_ROWS = 10000;

// ── Lista curada de datasets ──────────────────────────────────────────────────

export const SNS_DATASETS: SnsDatasetCfg[] = [
  // 1. Conta do SNS — execução orçamental (nacional, mensal acumulada)
  {
    dataset: "conta-do-servico-nacional-de-saude",
    name: "Conta do SNS — Despesa Efetiva Acumulada (M€)",
    valueCol: "execucao_acumulada_despesa_efectiva",
    periodCol: "tempo",
    theme: "finanças públicas",
    unit: "M€",
    periodicity: "mensal",
  },
  // 2. Demora média antes da cirurgia (instituição, mensal)
  {
    dataset: "demora-media-antes-da-cirurgia",
    name: "Demora Média antes da Cirurgia (dias)",
    valueCol: "demora_media_antes_da_cirurgia",
    periodCol: "tempo",
    regionCols: ["instituicao", "regiao"],
    theme: "saúde",
    unit: "dias",
    periodicity: "mensal",
  },
  // 3. Monitorização sazonal — cuidados hospitalares (ARS + indicador, mensal)
  {
    dataset: "monitorizacao-sazonal-csh",
    name: "Atividade nos Cuidados Saúde Hospitalares — Monitorização Sazonal",
    valueCol: "valor",
    periodCol: "periodo",
    regionCols: ["ars"],
    categoryCol: "indicador",
    theme: "saúde",
    unit: "vários",
    periodicity: "mensal",
  },
  // 4. Monitorização sazonal — cuidados primários (ARS + indicador, mensal)
  {
    dataset: "monitorizacao-sazonal-csp",
    name: "Atividade nos Cuidados Saúde Primários — Monitorização Sazonal",
    valueCol: "valor",
    periodCol: "periodo",
    regionCols: ["ars"],
    categoryCol: "indicador",
    theme: "saúde",
    unit: "vários",
    periodicity: "mensal",
  },
  // 5. Prazo médio de pagamento a fornecedores (instituição, mensal)
  {
    dataset: "tempo-medio-de-pagamento-das-instituicoes-do-sns-a-fornecedores",
    name: "Prazo Médio de Pagamento a Fornecedores (dias)",
    valueCol: "prazo_medio_de_pagamento",
    periodCol: "tempo",
    regionCols: ["instituicao", "regiao"],
    theme: "finanças públicas",
    unit: "dias",
    periodicity: "mensal",
  },
  // 6. Despesa com medicamentos nos hospitais do SNS (região, mensal)
  {
    dataset: "despesa-com-medicamentos-nos-hospitais-do-sns",
    name: "Despesa com Medicamentos nos Hospitais do SNS (€)",
    valueCol: "encargos_sns_hospitalar",
    periodCol: "tempo",
    regionCols: ["regiao"],
    theme: "finanças públicas",
    unit: "€",
    periodicity: "mensal",
  },
  // 7. Utentes inscritos em cuidados de saúde primários (ARS/ACES, mensal)
  {
    dataset: "utentes-inscritos-em-cuidados-de-saude-primarios",
    name: "Utentes Inscritos em Cuidados de Saúde Primários (N.º)",
    valueCol: "utentes_inscritos_csp",
    periodCol: "periodo",
    regionCols: ["aces", "ars"],
    theme: "saúde",
    unit: "N.º",
    periodicity: "mensal",
  },
  // 8. Contratos públicos do SNS por NIF (portal-base, eventos diários)
  {
    dataset: "portal-base",
    name: "Contratos Públicos do SNS (portal-base, por NIF)",
    valueCol: "preco_contratual",
    periodCol: "data_de_celebracao_do_contrato",
    regionCols: ["entidades_adjudicantes_normalizado"],
    categoryCol: "tipos_de_contrato",
    theme: "contratação pública",
    unit: "€",
    periodicity: "diária",
  },
];

// ── Ingestão ─────────────────────────────────────────────────────────────────

/**
 * Itera SNS_DATASETS, faz fetch via ODS, arquiva o raw, mapeia e faz upsert.
 * Erros por dataset são logged mas não interrompem os restantes.
 */
export async function ingestTransparenciaSns(): Promise<{ indicators: number; values: number }> {
  let totalIndicators = 0;
  let totalValues = 0;

  for (const cfg of SNS_DATASETS) {
    try {
      const records = await odsRecords(SNS_BASE_URL, cfg.dataset, SNS_ROWS);
      if (records.length === 0) {
        console.warn(`[sns] ${cfg.dataset} → ODS sem registos — ignorado`);
        continue;
      }

      // Snapshot raw (preservação máxima)
      await archiveRaw(
        {
          source: "sns",
          kind: "json",
          fileName: `${cfg.dataset}.json`,
          url: `${SNS_BASE_URL}/api/explore/v2.1/catalog/datasets/${cfg.dataset}/records`,
          meta: { dataset: cfg.dataset, rows: records.length, baseUrl: SNS_BASE_URL },
        },
        Buffer.from(JSON.stringify(records), "utf-8"),
      );

      const { indicator, values } = mapSnsRecords(records, cfg);
      if (values.length === 0) {
        console.warn(`[sns] ${cfg.dataset} → 0 valores após mapeamento — ignorado`);
        continue;
      }

      await upsertIndicator(indicator);
      const n = await upsertIndicatorValues(values);

      totalIndicators++;
      totalValues += n;
      console.log(`[sns] ${cfg.dataset} OK — ${records.length} registos, ${n} valores`);
    } catch (err) {
      console.warn(`[sns] ${cfg.dataset} erro:`, (err as any)?.message ?? err);
    }
  }

  return { indicators: totalIndicators, values: totalValues };
}
