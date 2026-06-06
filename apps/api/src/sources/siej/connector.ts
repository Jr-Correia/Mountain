/**
 * Conector SIEJ — "Crimes registados pelas autoridades policiais por município"
 * (DGPJ / Estatísticas da Justiça, via dados.gov.pt).
 *
 * Fonte:  dados.gov.pt → dataset "Crimes registados (2014-1993) por localização"
 *         slug: crimes-registados-2014-1993-por-localizacao
 *         recurso XLSX: Crimesregistados20141993porlocalizacao.xlsx
 *         Publicado pela Direção-Geral da Política de Justiça (SIEJ).
 *
 * ÚNICA série de criminalidade com granularidade de MUNICÍPIO em dado aberto
 * (a série moderna do SIEJ e o dataset nacional só descem a NUTS — redundante
 * com a série INE já ingerida). Cobre 1993–2014 por município (22 anos).
 *
 * Fluxo (tolerante; erros são logged, não relançados):
 *   1. Resolve o URL do XLSX mais recente via API uData dados.gov.pt
 *      (resolveResourceUrl — robusto a alterações do URL com timestamp).
 *   2. fetch (AbortSignal.timeout) + delay educado.
 *   3. Guarda de magic-bytes: XLSX é um ZIP ("PK\x03\x04").
 *   4. archiveRaw — snapshot dos bytes originais (independência de terceiros).
 *   5. XLSX → matriz 2D (1.ª sheet, header:1, raw:false → strings).
 *   6. mapSiejCrimesMunicipio — parser puro → 1 indicador × N valores.
 *   7. upsertIndicator + upsertIndicatorValues.
 */

import * as XLSX from "xlsx";
import { resolveResourceUrl } from "../dados-gov/client";
import { archiveRaw } from "../../repo/source-files";
import { upsertIndicator, upsertIndicatorValues } from "../../repo/indicators";
import { mapSiejCrimesMunicipio } from "./parse";

const SOURCE = "SIEJ";
const DATASET_SLUG = "crimes-registados-2014-1993-por-localizacao";
const TIMEOUT_MS = 30_000;
const DELAY_MS = 1500;

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Mountain/1.0",
  Accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/octet-stream,*/*",
  "Accept-Language": "pt-PT,pt;q=0.9,en;q=0.8",
};

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** XLSX (bytes) → matriz 2D de strings (1.ª sheet). IO-only; mantém o parser puro. */
export function xlsxToMatrix(bytes: Uint8Array): string[][] {
  const wb = XLSX.read(bytes, { type: "array", raw: false });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json<string[]>(ws, {
    header: 1,
    defval: null,
    raw: false,
  }) as unknown as string[][];
}

export interface IngestSiejResult {
  indicators: number;
  values: number;
}

/**
 * Ingestão de crimes registados por município (SIEJ / DGPJ).
 * Tolerante: erros individuais são logged mas não relançados — devolve as
 * contagens upsertadas (0/0 se a fonte estiver inacessível).
 */
export async function ingestSiej(): Promise<IngestSiejResult> {
  let indicators = 0;
  let values = 0;

  try {
    // 1. Resolver URL do XLSX mais recente.
    const url = await resolveResourceUrl(DATASET_SLUG, /\.xlsx$/i);
    console.log(`[SIEJ] a descarregar: ${url}`);

    // 2. Fetch (timeout + delay educado).
    await sleep(DELAY_MS);
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`SIEJ XLSX HTTP ${res.status} — ${url}`);
    const bytes = new Uint8Array(await res.arrayBuffer());

    // 3. Guarda de magic-bytes: XLSX = ZIP "PK\x03\x04".
    const isZip =
      bytes.length > 4 &&
      bytes[0] === 0x50 && bytes[1] === 0x4b &&
      bytes[2] === 0x03 && bytes[3] === 0x04;
    if (!isZip) {
      console.warn(`[SIEJ] resposta não é um XLSX (link partido?) — ignorado (${url})`);
      return { indicators: 0, values: 0 };
    }

    // 4. archiveRaw — snapshot dos bytes originais.
    const fileName = `siej-crimes-municipio-${new Date().toISOString().slice(0, 10)}.xlsx`;
    await archiveRaw(
      { source: SOURCE, kind: "xlsx", fileName, url, meta: { dataset: DATASET_SLUG } },
      Buffer.from(bytes),
    );

    // 5. XLSX → matriz 2D.
    const matrix = xlsxToMatrix(bytes);

    // 6. Parser puro.
    const { indicator, values: mapped } = mapSiejCrimesMunicipio(matrix);
    if (mapped.length === 0) {
      console.warn("[SIEJ] parser devolveu 0 valores — ignorado");
      return { indicators: 0, values: 0 };
    }

    // 7. Upsert.
    await upsertIndicator(indicator);
    const n = await upsertIndicatorValues(mapped);
    indicators = 1;
    values = n;
    console.log(`[SIEJ] ${indicator.id} OK — ${n} valores (${indicator.name.slice(0, 60)})`);
  } catch (err) {
    console.warn("[SIEJ] ingestão falhou:", (err as any)?.message ?? err);
  }

  return { indicators, values };
}
