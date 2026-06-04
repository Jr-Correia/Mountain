/**
 * Conector Municípios Open Data (CKAN + Opendatasoft)
 *
 * `MUNI_DATASETS`: lista curada de 3 datasets validados ao vivo em 2026-06-04.
 *
 * Datasets confirmados:
 *   1. Porto Digital CKAN — "Procura Atend. Presencial por Área e Ano"
 *      baseUrl: https://opendata.porto.digital
 *      downloadUrl: recurso CSV (CKAN datastore_search retorna 404 neste portal;
 *                   CSV download directo funciona)
 *
 *   2. Porto Digital CKAN — "Nº Registos BdE por Assunto e Ano"
 *      (Balcão do Empreendedor — licenciamento e espaço público)
 *
 *   3. ODS (placeholder/futuro) — entrada com platform:"ods" para demonstrar
 *      a cadeia ODS; será activada quando um portal PT ODS estiver acessível.
 *      A MUNI_DATASETS mantém a entrada para que ingestMunicipios a tente
 *      (tolerante — falha silenciosa se sem dados).
 *
 * Todos os erros por dataset são capturados isoladamente (não param os outros).
 */

import type { MuniDatasetCfg } from "./parse";
import { mapMunicipioDataset } from "./parse";
import { ckanCsvDownload, parseCsvRecords, odsRecords } from "./client";
import { archiveRaw } from "../../repo/source-files";
import { upsertIndicator, upsertIndicatorValues } from "../../repo/indicators";

// ── Dataset curado ────────────────────────────────────────────────────────────

export interface MuniDatasetEntry extends MuniDatasetCfg {
  platform: "ckan" | "ods";
  baseUrl: string;
  /** CKAN: URL de download directo do recurso CSV */
  ckanDownloadUrl?: string;
  /** ODS: ID do dataset no portal */
  odsDatasetId?: string;
}

export const MUNI_DATASETS: MuniDatasetEntry[] = [
  // ── CKAN: Porto Digital ────────────────────────────────────────────────────
  {
    platform: "ckan",
    baseUrl: "https://opendata.porto.digital",
    ckanDownloadUrl:
      "https://opendata.porto.digital/dataset/a6d2764b-edc4-4895-a199-ff6ae74f31c8/resource/f2cb2503-07e1-45b8-af18-11e478fbc091/download/atendimento-multicanal-procura-atend-presencial-por-area-e-ano.csv",
    muniSlug: "porto",
    datasetSlug: "atd-presencial-por-area",
    muniName: "Porto",
    indicatorName: "Procura de Atendimento Presencial por Área (CMP)",
    valueCol: "Proc. ATD Presencial",
    periodCol: "Ano",
    categoryCol: "Área de Atendimento",
    theme: "administração municipal",
    unit: "N.º atendimentos",
    periodicity: "anual",
  },
  {
    platform: "ckan",
    baseUrl: "https://opendata.porto.digital",
    ckanDownloadUrl:
      "https://opendata.porto.digital/dataset/079a7be5-0be2-48f7-a3d1-6835cacc8b74/resource/ae2b81d9-4b57-4d84-aabd-19a16db7074b/download/balcao-do-empreendedor-no-registos-efetuados-no-balcao-do-empreendedor-por-assunto-e.csv",
    muniSlug: "porto",
    datasetSlug: "bde-registos-por-assunto",
    muniName: "Porto",
    indicatorName: "Registos no Balcão do Empreendedor por Assunto (CMP)",
    valueCol: "BdE Total",
    periodCol: "Ano",
    categoryCol: "Assunto",
    theme: "economia local",
    unit: "N.º registos",
    periodicity: "anual",
  },
  // ── ODS: placeholder (activa quando portal PT ODS estiver acessível) ────────
  // Em 2026-06-04 não foi encontrado nenhum portal municipal PT com ODS API activa.
  // Esta entrada usa odsRecords() — se não retornar dados, é tolerada e ignorada.
  {
    platform: "ods",
    // NOTA: dados.gov.pt é um portal CKAN, não Opendatasoft (ODS). Esta entrada é
    // um placeholder não-funcional até que seja identificado um portal municipal PT
    // com API Opendatasoft real. O conector tolera a ausência de dados silenciosamente.
    baseUrl: "https://dados.gov.pt",
    odsDatasetId: "execucao-orcamental-municipios",
    muniSlug: "pt-nacional",
    datasetSlug: "execucao-orcamental",
    muniName: "Portugal (nacional)",
    indicatorName: "Execução Orçamental dos Municípios",
    valueCol: "valor_executado",
    periodCol: "ano",
    categoryCol: "rubrica",
    theme: "finanças públicas",
    unit: "€",
    periodicity: "anual",
  },
];

// ── Ingestão ─────────────────────────────────────────────────────────────────

/**
 * Itera MUNI_DATASETS, faz fetch, arquiva raw, mapeia e faz upsert.
 * Erros por dataset são logged mas não interrompem os restantes.
 */
export async function ingestMunicipios(): Promise<{ indicators: number; values: number }> {
  let totalIndicators = 0;
  let totalValues = 0;

  for (const entry of MUNI_DATASETS) {
    try {
      let records: Record<string, unknown>[];
      let rawBytes: Buffer;
      let rawFileName: string;

      if (entry.platform === "ckan") {
        if (!entry.ckanDownloadUrl) {
          console.warn(`[municipios] ${entry.datasetSlug} sem ckanDownloadUrl — ignorado`);
          continue;
        }
        const csv = await ckanCsvDownload(entry.ckanDownloadUrl);
        if (!csv) {
          console.warn(`[municipios] ${entry.datasetSlug} CSV vazio — ignorado`);
          continue;
        }
        rawBytes = Buffer.from(csv, "utf-8");
        rawFileName = `${entry.muniSlug}-${entry.datasetSlug}.csv`;
        records = parseCsvRecords(csv) as Record<string, unknown>[];
      } else {
        // ODS
        if (!entry.odsDatasetId) {
          console.warn(`[municipios] ${entry.datasetSlug} sem odsDatasetId — ignorado`);
          continue;
        }
        const recs = await odsRecords(entry.baseUrl, entry.odsDatasetId);
        if (recs.length === 0) {
          console.warn(`[municipios] ${entry.datasetSlug} ODS sem registos — ignorado`);
          continue;
        }
        rawBytes = Buffer.from(JSON.stringify(recs), "utf-8");
        rawFileName = `${entry.muniSlug}-${entry.datasetSlug}.json`;
        records = recs;
      }

      // Arquivo raw
      await archiveRaw(
        {
          source: `municipios:${entry.muniSlug}`,
          kind: entry.platform === "ckan" ? "csv" : "json",
          fileName: rawFileName,
          url: entry.platform === "ckan" ? entry.ckanDownloadUrl : undefined,
          meta: {
            platform: entry.platform,
            baseUrl: entry.baseUrl,
            datasetSlug: entry.datasetSlug,
            muniName: entry.muniName,
          },
        },
        rawBytes,
      );

      // Mapear + upsert
      const { indicator, values } = mapMunicipioDataset(records, entry);
      if (values.length === 0) {
        console.warn(`[municipios] ${entry.datasetSlug} → 0 valores após mapeamento — ignorado`);
        continue;
      }

      await upsertIndicator(indicator);
      const n = await upsertIndicatorValues(values);

      totalIndicators++;
      totalValues += n;
      console.log(
        `[municipios] ${entry.muniName}/${entry.datasetSlug} OK — ${n} valores`,
      );
    } catch (err) {
      console.warn(`[municipios] ${entry.muniSlug}/${entry.datasetSlug} erro:`, err);
    }
  }

  return { indicators: totalIndicators, values: totalValues };
}
