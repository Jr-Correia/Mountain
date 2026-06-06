/**
 * Conector de ingestão de jurisprudência (DGSI).
 * Orquestra: por tribunal → fetch pesquisa full-text (?SearchView) →
 * archiveRaw (HTML cru da página de resultados) → parse → opcional
 * enriquecimento de sumário (documento individual, ISO-8859-1) → upsert.
 *
 * Tolerante: erros de rede/parse por tribunal são absorvidos.
 */

import {
  COURTS,
  SEARCH_QUERY,
  searchUrl,
  parseAcordaos,
  parseAcordaoDoc,
  classifyCrimes,
} from "./acordaos";
import type { JurisRecord } from "./acordaos";
import { archiveRaw } from "../../repo/source-files";
import { upsertJurisprudence } from "../../repo/jurisprudence";

const UA =
  "MountainBot/1.0 (plataforma civica anti-corrupcao; contacto: mountain@civic.pt)";

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchText(url: string, latin1 = false): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      console.warn(`[dgsi] HTTP ${res.status} para ${url}`);
      return null;
    }
    if (latin1) return Buffer.from(await res.arrayBuffer()).toString("latin1");
    return await res.text();
  } catch (err) {
    console.warn(`[dgsi] falha de rede: ${url}:`, (err as Error).message);
    return null;
  }
}

export interface IngestJurisOptions {
  /** Resultados máximos por tribunal (SearchMax). */
  count?: number;
  /** Quantos sumários (documento individual) ir buscar por tribunal. */
  enrichPerCourt?: number;
  /** Subconjunto de tribunais (default: todos). */
  courts?: string[];
}

export interface IngestJurisResult {
  acordaos: number;
  byCourt: Record<string, number>;
}

/**
 * Ingere acórdãos crime-relevantes de todos os tribunais configurados.
 * Arquiva o HTML cru de cada página de resultados em `source_files`.
 */
export async function ingestJurisprudence(
  opts: IngestJurisOptions = {},
): Promise<IngestJurisResult> {
  const count = opts.count ?? 50;
  const enrichPerCourt = opts.enrichPerCourt ?? 5;
  const courts = opts.courts ?? Object.keys(COURTS);

  const all: JurisRecord[] = [];
  const byCourt: Record<string, number> = {};

  for (const court of courts) {
    if (!COURTS[court]) {
      console.warn(`[dgsi] tribunal desconhecido, ignorado: ${court}`);
      continue;
    }

    const url = searchUrl(court, SEARCH_QUERY, count);
    const html = await fetchText(url);
    if (!html) {
      byCourt[court] = 0;
      await delay(800);
      continue;
    }

    // Arquivar HTML cru da página de resultados (evidência).
    try {
      await archiveRaw(
        {
          source: "DGSI",
          kind: "html",
          fileName: `acordaos-${court.toLowerCase()}-search.html`,
          url,
          meta: {
            court,
            query: SEARCH_QUERY,
            scraper: "dgsi-searchview",
            fetched_at: new Date().toISOString(),
          },
        },
        Buffer.from(html, "utf-8"),
      );
    } catch (e) {
      console.warn(`[dgsi] falha ao arquivar HTML ${court}:`, (e as any)?.message ?? e);
    }

    const records = parseAcordaos(html, court);
    console.log(`[dgsi] ${court}: ${records.length} acórdãos extraídos`);

    // Enriquecer os primeiros N com sumário (documento individual, latin1).
    const toEnrich = Math.min(enrichPerCourt, records.length);
    for (let i = 0; i < toEnrich; i++) {
      const r = records[i];
      if (!r.url) continue;
      const docHtml = await fetchText(r.url, /* latin1 */ true);
      if (docHtml) {
        const doc = parseAcordaoDoc(docHtml);
        if (doc.summary) r.summary = doc.summary;
        if (!r.date && doc.date) r.date = doc.date;
        if (doc.descriptors.length > r.descriptors.length) r.descriptors = doc.descriptors;
        r.crimeTags = classifyCrimes(
          [r.processNum, r.descriptors.join(" "), r.summary ?? ""].join(" "),
        );
        (r.raw as Record<string, unknown>).summary = r.summary;
      }
      await delay(400);
    }

    all.push(...records);
    byCourt[court] = records.length;
    await delay(800);
  }

  let acordaos = 0;
  if (all.length > 0) {
    acordaos = await upsertJurisprudence(all);
    console.log(`[dgsi] ${acordaos} acórdãos inseridos/atualizados`);
  } else {
    console.warn("[dgsi] nenhum acórdão obtido (fonte indisponível ou estrutura alterada)");
  }

  return { acordaos, byCourt };
}
