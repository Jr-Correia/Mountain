/**
 * Conector SICO-eVM — mortalidade diária/semanal (espelho de mortalidade PT).
 *
 * Fonte (verificada ao vivo 2026-06-05): repositório aberto dssg-pt/dados-SICOeVM,
 *   ramo `master` (NÃO `main` — `main` devolve 404). Ficheiro CSV raw no GitHub:
 *     https://raw.githubusercontent.com/dssg-pt/dados-SICOeVM/master/mortalidade_concelhos.csv
 *   Matriz larga: coluna "Semana" (WW-YYYY) + 1 coluna por concelho (óbitos semanais).
 *
 * Fluxo:
 *   1. fetch do CSV raw (em memória)
 *   2. archiveRaw — snapshot dos bytes em disco + source_files
 *   3. mapSicoEvmConcelhos — parser puro → 1 indicador × N valores (semana × concelho)
 *   4. upsertIndicator + upsertIndicatorValues
 *
 * SEM migração nova — mapeia para o backbone indicators/indicator_values.
 * Tolerante: erros são logged mas não relançados (allSettled no orquestrador).
 */

import { archiveRaw } from "../../repo/source-files";
import { upsertIndicator, upsertIndicatorValues } from "../../repo/indicators";
import { mapSicoEvmConcelhos } from "./parse";

/** URL raw do CSV de mortalidade por concelho (ramo `master`, confirmado ao vivo). */
export const SICO_EVM_CONCELHOS_URL =
  "https://raw.githubusercontent.com/dssg-pt/dados-SICOeVM/master/mortalidade_concelhos.csv";

/**
 * Ingestão de mortalidade por concelho (SICO-eVM).
 * Devolve { indicators, values } com as contagens upsertadas.
 */
export async function ingestSicoEvm(): Promise<{ indicators: number; values: number }> {
  let totalIndicators = 0;
  let totalValues = 0;

  try {
    console.log(`[sico-evm] a descarregar: ${SICO_EVM_CONCELHOS_URL}`);
    const res = await fetch(SICO_EVM_CONCELHOS_URL, {
      headers: { "User-Agent": "Mozilla/5.0 Mountain/1.0" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      throw new Error(`SICO-eVM CSV HTTP ${res.status} — ${SICO_EVM_CONCELHOS_URL}`);
    }
    const arrBuf = await res.arrayBuffer();
    const bytes = new Uint8Array(arrBuf);
    const csvText = Buffer.from(bytes).toString("utf-8");

    // 2. Snapshot raw (preservação máxima)
    await archiveRaw(
      {
        source: "SICO-eVM",
        kind: "csv",
        fileName: `mortalidade_concelhos-${new Date().toISOString().slice(0, 10)}.csv`,
        url: SICO_EVM_CONCELHOS_URL,
        meta: { bytes: bytes.length },
      },
      Buffer.from(bytes),
    );

    // 3. Mapear com o parser puro
    const { indicator, values } = mapSicoEvmConcelhos(csvText);
    if (values.length === 0) {
      console.warn("[sico-evm] parser devolveu 0 valores — ignorado");
      return { indicators: 0, values: 0 };
    }

    // 4. Upsert
    await upsertIndicator(indicator);
    const n = await upsertIndicatorValues(values);
    totalIndicators++;
    totalValues += n;
    console.log(
      `[sico-evm] ${indicator.id} OK — ${n} valores (${indicator.lastPeriod ?? "?"})`,
    );
  } catch (err) {
    console.warn("[sico-evm] ingestão falhou:", (err as any)?.message ?? err);
  }

  return { indicators: totalIndicators, values: totalValues };
}
