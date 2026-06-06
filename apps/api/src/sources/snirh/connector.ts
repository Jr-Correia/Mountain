/**
 * Conector SNIRH — Armazenamento Mensal nas Albufeiras (APAmbiente).
 *
 * ──────────────────────────────────────────────────────────────────────────────
 * RECON AO VIVO (05-Jun-2026)
 *
 * O portal SNIRH (snirh.apambiente.pt) tem DUAS faces:
 *   • "Dados de Base" (_dadosbase/…/janela_verdados.php): séries por estação/parâmetro,
 *     MAS é uma UI interativa stateful — o export depende do estado de filtros
 *     guardado na PHPSESSID; sem URL de export estável e parametrizável. NÃO usado.
 *   • "Dados Sintetizados" (_dadossintese/albufeiras/…): páginas ESTÁVEIS e
 *     parametrizáveis por ano hidrológico, SEM sessão. É o que ingerimos.
 *
 * ENDPOINT (estável, sem sessão, sem chave):
 *   https://snirh.apambiente.pt/snirh/_dadossintese/albufeiras/tabelas/tabelageral.php
 *       ?percOUvolum=0&anohi={ANO}
 *   Devolve HTML (ISO-8859-1) com a matriz mensal de % de armazenamento por bacia
 *   hidrográfica para 2 anos hidrológicos (anohi-1 e anohi) + média climatológica.
 *
 * LIMITAÇÃO (reportada honestamente):
 *   - A granularidade pública estável é a BACIA HIDROGRÁFICA (12 bacias), não a
 *     albufeira/concelho individual. As tabelas por albufeira (umaAlbufeira.php) e
 *     os níveis hidrométricos por estação ficam atrás da UI stateful _dadosbase.
 *   - Por isso o JOIN a muni_crosswalk é por bacia→concelhos (1:N), não 1:1. Ver
 *     docs/data-catalog.md para o mapeamento bacia→distritos/concelhos dominantes.
 *
 * FLUXO:
 *   1. Para cada ano-âncora em ANOS_HIDRO: fetch da tabelageral.php (com retry).
 *   2. archiveRaw (bytes HTML originais → data/raw/ + source_files).
 *   3. mapSnirhArmazenamento (parser puro) → { indicator, values }.
 *   4. upsertIndicator + upsertIndicatorValues (idempotente, ON CONFLICT DO UPDATE).
 *   Tolerante: um ano que falhe não derruba os restantes.
 * ──────────────────────────────────────────────────────────────────────────────
 */

import { upsertIndicator, upsertIndicatorValues } from "../../repo/indicators";
import { archiveRaw } from "../../repo/source-files";
import { mapSnirhArmazenamento, INDICATOR_PCT_ID } from "./parse";
import type { IndicatorValue } from "../../domain/indicator";

const BASE =
  "https://snirh.apambiente.pt/snirh/_dadossintese/albufeiras/tabelas/tabelageral.php";

const SOURCE_NAME = "SNIRH Albufeiras";

/**
 * Anos hidrológicos-âncora a ingerir. Cada âncora `Y` traz os anos hidrológicos
 * `Y-1/Y` e `Y/Y+1`. Âncoras de 2 em 2 anos cobrem o histórico sem duplicar
 * trabalho (o upsert é idempotente, pelo que sobreposições são inofensivas).
 */
const ANOS_HIDRO = [2010, 2012, 2014, 2016, 2018, 2020, 2022, 2024];

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fetch do HTML de um ano-âncora, com retry em 503/timeout. Devolve string latin1. */
async function fetchTabela(ano: number, attempt = 1): Promise<string> {
  const url = `${BASE}?percOUvolum=0&anohi=${ano}`;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 Mountain/1.0 (+OSINT civic-tech)" },
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 503 && attempt < 3) {
      await delay(1500 * attempt);
      return fetchTabela(ano, attempt + 1);
    }
    if (!res.ok) throw new Error(`SNIRH tabelageral HTTP ${res.status} — ${url}`);
    // A página declara charset=iso-8859-1 → decodificar como latin1.
    const buf = Buffer.from(await res.arrayBuffer());
    const html = buf.toString("latin1");

    // Arquivar bytes originais (preservação máxima).
    const fileName = `snirh-albufeiras-tabelageral-${ano}.html`;
    try {
      await archiveRaw({ source: SOURCE_NAME, kind: "html", fileName, url }, buf);
    } catch (e) {
      console.warn(`[SNIRH] archiveRaw falhou (${fileName}):`, (e as any)?.message ?? e);
    }
    return html;
  } catch (err) {
    if (attempt < 3 && (err as any)?.name === "TimeoutError") {
      await delay(1500 * attempt);
      return fetchTabela(ano, attempt + 1);
    }
    throw err;
  }
}

/**
 * Ingestão de armazenamento mensal nas albufeiras (SNIRH/APAmbiente).
 * Itera os anos-âncora, despivota cada matriz e faz upsert no backbone
 * indicators/indicator_values. Devolve { indicators, values }.
 */
export async function ingestSnirh(): Promise<{ indicators: number; values: number }> {
  // Acumular todas as observações de todos os anos num único mapa por chave,
  // para um único upsert idempotente (o indicador é o mesmo em todos os anos).
  const byKey = new Map<string, IndicatorValue>();
  let indicatorSaved = false;

  for (const ano of ANOS_HIDRO) {
    try {
      const html = await fetchTabela(ano);
      const { indicator, values } = mapSnirhArmazenamento(html);

      if (values.length === 0) {
        console.warn(`[SNIRH] ano ${ano}: 0 observações — ignorado`);
        continue;
      }

      if (!indicatorSaved) {
        await upsertIndicator(indicator);
        indicatorSaved = true;
      }

      for (const v of values) {
        byKey.set(`${v.regionCode}|${v.period}`, v);
      }
      console.log(`[SNIRH] ano-âncora ${ano}: ${values.length} observações`);
    } catch (err) {
      console.error(`[SNIRH] ano ${ano}: erro —`, (err as any)?.message ?? err);
    }
  }

  const merged = [...byKey.values()];
  if (merged.length === 0) {
    console.warn("[SNIRH] nenhuma observação ingerida");
    return { indicators: 0, values: 0 };
  }

  const n = await upsertIndicatorValues(merged);
  console.log(
    `[SNIRH] concluído — indicador ${INDICATOR_PCT_ID}, ${n} observações (bacia × mês)`,
  );
  return { indicators: indicatorSaved ? 1 : 0, values: n };
}
