/**
 * Harvester do catálogo INE (xml_indic.jsp).
 *
 * harvestIneCatalog() — faz fetch do XML completo (~10k indicadores),
 *   arquiva o raw, faz parse e upsert na tabela ine_catalog.
 *
 * ingestIneCatalogWave() — selecciona entradas pendentes e ingere os
 *   valores de cada indicador com uma pausa entre chamadas (gentileza).
 */

import { archiveRaw } from "../../repo/source-files";
import {
  markCatalogIngested,
  selectCatalogForIngest,
  upsertIneCatalog,
} from "../../repo/ine-catalog";
import { parseIneCatalog } from "./catalog-parse";
import { ingestOneIne } from "./connector";

// ── constantes ────────────────────────────────────────────────────────────────

/**
 * opc=3 → ~330 indicadores principais (resposta ~0.5 MB, completa em <1s — fiável).
 * opc=2 → catálogo completo (~10k). O servidor do INE gera-o tão lentamente que o
 *   corpo da resposta NÃO completa em 300s (TimeoutError) — é best-effort/opcional.
 */
function catalogUrl(opc: 2 | 3): string {
  return `https://www.ine.pt/ine/xml_indic.jsp?opc=${opc}&lang=PT`;
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

// ── harvest ───────────────────────────────────────────────────────────────────

/**
 * Faz fetch do catálogo XML completo do INE (opc=2, ~10k indicadores),
 * arquiva o raw em source_files e faz upsert em ine_catalog.
 *
 * Tolerante: não lança exceção se o parse devolver entradas parciais.
 * Devolve { catalogued: number } com a contagem de linhas upserted.
 */
export interface HarvestOpts {
  /** 3 = ~330 principais (rápido/fiável — default); 2 = completo ~10k (best-effort, lento). */
  opc?: 2 | 3;
  timeoutMs?: number;
}

export async function harvestIneCatalog(opts: HarvestOpts = {}): Promise<{ catalogued: number }> {
  const opc = opts.opc ?? 3;
  const timeoutMs = opts.timeoutMs ?? (opc === 2 ? 600_000 : 120_000);
  const url = catalogUrl(opc);
  console.log(`[INE-catálogo] a fazer fetch do catálogo XML (opc=${opc}, timeout=${timeoutMs / 1000}s)…`);

  const res = await fetch(url, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    throw new Error(`[INE-catálogo] HTTP ${res.status} ${res.statusText}`);
  }

  const xml = await res.text();
  console.log(`[INE-catálogo] XML recebido (${(xml.length / 1024).toFixed(0)} KB)`);

  // Arquivar raw
  try {
    await archiveRaw(
      { source: "INE-catálogo", kind: "xml", fileName: `catalogo-opc${opc}.xml`, url },
      Buffer.from(xml, "utf-8"),
    );
  } catch (archiveErr) {
    // Não fatal — prosseguir mesmo se o arquivo em disco falhar
    console.warn("[INE-catálogo] arquivo raw falhou:", archiveErr);
  }

  const entries = parseIneCatalog(xml);
  console.log(`[INE-catálogo] parseados ${entries.length} indicadores`);

  const catalogued = await upsertIneCatalog(entries);
  console.log(`[INE-catálogo] upsert concluído: ${catalogued} linhas`);

  return { catalogued };
}

// ── wave ingester ─────────────────────────────────────────────────────────────

export interface WaveOpts {
  themes?: string[];
  limit?: number;
  delayMs?: number;
  /** Shard determinístico {k,i} para drenagem paralela (workers disjuntos). */
  shard?: { k: number; i: number };
}

/**
 * Ingere os valores dos indicadores pendentes em vagas.
 *
 * Selecciona até `limit` entradas com values_ingested_at IS NULL,
 * chama ingestOneIne por cada uma (com pausa de delayMs entre chamadas),
 * e marca como ingerida.
 *
 * Um erro num indicador individual não interrompe a vaga.
 * Devolve { indicators, values } totais da vaga.
 */
export async function ingestIneCatalogWave(
  opts: WaveOpts = {},
): Promise<{ indicators: number; values: number }> {
  const limit = opts.limit ?? 200;
  const delayMs = opts.delayMs ?? 150;
  const themes = opts.themes;
  const shard = opts.shard;

  const pending = await selectCatalogForIngest({ themes, limit, shard });
  console.log(`[INE-wave] ${pending.length} indicadores pendentes para ingerir`);

  let totalIndicators = 0;
  let totalValues = 0;

  for (let i = 0; i < pending.length; i++) {
    const entry = pending[i]!;

    // Pausa gentil entre pedidos (excepto o primeiro)
    if (i > 0 && delayMs > 0) {
      await new Promise((r) => setTimeout(r, delayMs));
    }

    try {
      const { values } = await ingestOneIne({
        varcd: entry.varcd,
        theme: entry.theme ?? undefined,
      });

      await markCatalogIngested(entry.varcd, values);

      totalIndicators++;
      totalValues += values;
      console.log(
        `[INE-wave] ${entry.varcd} OK — ${values} valores (${(entry.title ?? "").slice(0, 60)})`,
      );
    } catch (err) {
      console.warn(`[INE-wave] ${entry.varcd} erro — ignorado:`, err);
    }
  }

  console.log(
    `[INE-wave] vaga concluída: ${totalIndicators} indicadores, ${totalValues} valores`,
  );
  return { indicators: totalIndicators, values: totalValues };
}
