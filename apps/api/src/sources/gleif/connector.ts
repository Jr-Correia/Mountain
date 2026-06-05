/**
 * Conector GLEIF — Legal Entity Identifiers (LEI) de entidades portuguesas.
 *
 * Fonte: GLEIF API v1 (pública, CC0, sem autenticação)
 *   GET https://api.gleif.org/api/v1/lei-records
 *       ?filter[entity.legalAddress.country]=PT
 *       &page[size]=100&page[number]=N
 *   Resposta JSON:API:
 *     { meta:{ pagination:{ currentPage, lastPage, perPage, total } },
 *       links:{ next, last, ... },
 *       data:[ { type:"lei-records", id, attributes:{...} }, ... ] }
 *
 * Fluxo:
 *  1. Pagina por page[number] (1..lastPage) até esgotar ou atingir maxPages
 *  2. archiveRaw de cada página (JSON cru → data/raw/ + source_files)
 *  3. mapLeiRecord por registo (parser puro)
 *  4. upsertLeiEntities (bulk, ON CONFLICT DO UPDATE)
 *
 * Tolerante: erros de parse por registo são skipped com log; uma página que
 * falhe (após retry leve em 5xx/429/timeout) aborta só a corrida e devolve o
 * que já foi ingerido. Timeout + delay de cortesia em cada fetch externo.
 */

import { archiveRaw } from "../../repo/source-files";
import { upsertLeiEntities, type LeiEntity } from "../../repo/lei-entities";
import { mapLeiRecord } from "./parse";

const GLEIF_BASE = "https://api.gleif.org/api/v1/lei-records";
const SOURCE_NAME = "GLEIF";
const PAGE_SIZE = 100;            // máximo permitido pela API por página
const DEFAULT_MAX_PAGES = 200;    // teto de segurança (200 × 100 = 20 000 registos/corrida)
const FETCH_TIMEOUT_MS = 30_000;
const POLITE_DELAY_MS = 500;      // cortesia entre páginas
const RETRY_DELAYS = [1_000, 4_000]; // backoff leve em 5xx/429/timeout

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface IngestGleifOpts {
  /** País do endereço legal (ISO2). Default "PT". */
  country?: string;
  /** Teto de páginas a percorrer numa corrida. Default 200. */
  maxPages?: number;
  /** Tamanho de página (default 100, máximo da API). */
  pageSize?: number;
  /**
   * Páginas pré-carregadas (para testes sem rede). Cada elemento é o JSON cru de
   * uma resposta da API. Se fornecido, a rede NÃO é tocada.
   */
  pages?: Array<Record<string, unknown>>;
}

export interface IngestGleifResult {
  entities: number;       // registos upsertados
  skipped: number;        // registos que falharam o parse
  pages: number;          // páginas processadas
  total: number | null;   // meta.pagination.total reportado pela API (1.ª página)
}

/** Constrói o URL de uma página do GLEIF (filtro por país + paginação). */
export function buildGleifUrl(country: string, pageNumber: number, pageSize: number): string {
  const params = new URLSearchParams();
  params.set("filter[entity.legalAddress.country]", country.toUpperCase());
  params.set("page[size]", String(pageSize));
  params.set("page[number]", String(pageNumber));
  return `${GLEIF_BASE}?${params.toString()}`;
}

/** Lê meta.pagination.lastPage de uma resposta GLEIF (ou null). */
function lastPageOf(page: Record<string, unknown>): number | null {
  const lp = (page as any)?.meta?.pagination?.lastPage;
  return typeof lp === "number" && Number.isFinite(lp) ? lp : null;
}

/** Lê meta.pagination.total de uma resposta GLEIF (ou null). */
function totalOf(page: Record<string, unknown>): number | null {
  const t = (page as any)?.meta?.pagination?.total;
  return typeof t === "number" && Number.isFinite(t) ? t : null;
}

/** GET a uma página do GLEIF com timeout + retry em 5xx/429/timeout. */
async function fetchPage(url: string): Promise<Record<string, unknown>> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
    try {
      const res = await fetch(url, {
        method: "GET",
        headers: {
          Accept: "application/vnd.api+json",
          "User-Agent": "Mozilla/5.0 Mountain/1.0 (+anti-corruption OSINT)",
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.status >= 500 || res.status === 429) {
        throw new Error(`GLEIF HTTP ${res.status}`);
      }
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`GLEIF HTTP ${res.status} — ${text.slice(0, 200)}`);
      }
      return (await res.json()) as Record<string, unknown>;
    } catch (err) {
      lastErr = err;
      if (attempt < RETRY_DELAYS.length) {
        await delay(RETRY_DELAYS[attempt]);
        continue;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** Mapeia + upserta os registos de uma página. Tolerante a erros por registo. */
async function ingestPage(
  page: Record<string, unknown>,
): Promise<{ upserted: number; skipped: number }> {
  const list = Array.isArray(page.data) ? (page.data as Record<string, unknown>[]) : [];
  const buffer: LeiEntity[] = [];
  let skipped = 0;
  for (const rec of list) {
    try {
      buffer.push(mapLeiRecord(rec));
    } catch (err) {
      skipped++;
      if (skipped === 1) {
        console.warn("[GLEIF] registo skipped:", (err as any)?.message ?? err);
      }
    }
  }
  const upserted = await upsertLeiEntities(buffer);
  return { upserted, skipped };
}

/**
 * Ingestão de registos LEI do GLEIF para entidades de um país (default PT).
 * Tolerante: erros individuais não derrubam a corrida.
 */
export async function ingestGleif(opts: IngestGleifOpts = {}): Promise<IngestGleifResult> {
  const country = (opts.country ?? "PT").toUpperCase();
  const maxPages = opts.maxPages ?? DEFAULT_MAX_PAGES;
  const pageSize = opts.pageSize ?? PAGE_SIZE;

  let totalEntities = 0;
  let totalSkipped = 0;
  let pagesDone = 0;
  let total: number | null = null;

  // ── Caminho de teste: páginas injetadas (sem rede) ──────────────────────────
  if (opts.pages) {
    for (const page of opts.pages) {
      if (total == null) total = totalOf(page);
      const { upserted, skipped } = await ingestPage(page);
      totalEntities += upserted;
      totalSkipped += skipped;
      pagesDone++;
    }
    return { entities: totalEntities, skipped: totalSkipped, pages: pagesDone, total };
  }

  // ── Caminho real: pagina por page[number] ───────────────────────────────────
  let lastPage: number | null = null;
  console.log(`[GLEIF] a ingerir entidades LEI de country=${country}`);

  for (let p = 1; p <= maxPages; p++) {
    const url = buildGleifUrl(country, p, pageSize);
    let page: Record<string, unknown>;
    try {
      page = await fetchPage(url);
    } catch (err) {
      console.warn(`[GLEIF] página ${p} falhou:`, (err as any)?.message ?? err);
      break; // aborta a corrida mas devolve o que já foi ingerido
    }

    if (total == null) {
      total = totalOf(page);
      lastPage = lastPageOf(page);
      console.log(`[GLEIF] total=${total} lastPage=${lastPage}`);
    }

    const list = Array.isArray(page.data) ? page.data : [];
    if (list.length === 0) break;

    // archiveRaw — grava o JSON cru da página
    try {
      const fileName = `gleif-${country.toLowerCase()}-${new Date()
        .toISOString()
        .slice(0, 10)}-p${String(p).padStart(4, "0")}.json`;
      await archiveRaw(
        { source: SOURCE_NAME, kind: "json", fileName, url, meta: { country, page: p } },
        Buffer.from(JSON.stringify(page)),
      );
    } catch (err) {
      console.warn("[GLEIF] archiveRaw falhou (continua):", (err as any)?.message ?? err);
    }

    const { upserted, skipped } = await ingestPage(page);
    totalEntities += upserted;
    totalSkipped += skipped;
    pagesDone++;

    // Última página? (sem mais dados ou atingiu lastPage reportado)
    if (lastPage != null && p >= lastPage) break;

    await delay(POLITE_DELAY_MS); // cortesia entre páginas
  }

  console.log(
    `[GLEIF] concluído — ${totalEntities} entidades, ${totalSkipped} skipped, ${pagesDone} páginas (total API=${total})`,
  );
  return { entities: totalEntities, skipped: totalSkipped, pages: pagesDone, total };
}
