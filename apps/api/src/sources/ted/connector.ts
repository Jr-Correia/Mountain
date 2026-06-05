/**
 * Conector TED — Tenders Electronic Daily (procurement público da UE).
 *
 * Fonte: TED Search API v3 (pública, sem autenticação)
 *   POST https://api.ted.europa.eu/v3/notices/search
 *   Body: { query, fields, limit, paginationMode:"ITERATION", iterationNextToken? }
 *   Resposta: { notices:[...], totalNoticeCount, iterationNextToken }
 *
 * Fluxo:
 *  1. Constrói a expert query (buyer-country=PRT [+ publication-date>=since])
 *  2. Pagina via iterationNextToken (scroll) até esgotar ou atingir maxPages
 *  3. archiveRaw de cada página (JSON cru → data/raw/ + source_files)
 *  4. mapTedNotice por notice (parser puro)
 *  5. upsertTedNotices (bulk, ON CONFLICT DO UPDATE)
 *
 * Tolerante: erros de parse por linha são skipped com log; erros de página
 * abortam só essa página (com retry leve) sem derrubar a ingestão.
 */

import { archiveRaw } from "../../repo/source-files";
import { upsertTedNotices, type TedNotice } from "../../repo/ted";
import { mapTedNotice } from "./parse";

const TED_SEARCH_URL = "https://api.ted.europa.eu/v3/notices/search";
const SOURCE_NAME = "TED";
const PAGE_LIMIT = 100;          // máximo permitido pela API por página
const DEFAULT_MAX_PAGES = 50;    // teto de segurança (50 × 100 = 5 000 notices/corrida)
const FETCH_TIMEOUT_MS = 30_000;
const RETRY_DELAYS = [1_000, 4_000]; // backoff leve em 5xx/timeout

// Projeção de campos pedida ao TED (multilingues onde aplicável).
const FIELDS = [
  "publication-number",
  "publication-date",
  "buyer-name",
  "buyer-country",
  "notice-title",
  "total-value",
  "winner-name",
  "classification-cpv",
  "procedure-type",
  "notice-type",
  "links",
];

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface IngestTedOpts {
  /** Só notices publicados em/após esta data ISO "YYYY-MM-DD" (filtro incremental). */
  since?: string;
  /** País do comprador (ISO3). Default "PRT". */
  country?: string;
  /** Teto de páginas a percorrer numa corrida. Default 50. */
  maxPages?: number;
  /**
   * Páginas pré-carregadas (para testes sem rede). Cada elemento é o JSON cru de
   * uma resposta da API. Se fornecido, a rede NÃO é tocada.
   */
  pages?: Array<Record<string, unknown>>;
}

export interface IngestTedResult {
  notices: number;   // notices upsertados
  skipped: number;   // linhas que falharam o parse
  pages: number;     // páginas processadas
  total: number | null; // totalNoticeCount reportado pela API (1.ª página)
}

/** Constrói a expert query do TED a partir das opções. */
export function buildTedQuery(opts: { since?: string; country?: string }): string {
  const country = (opts.country ?? "PRT").toUpperCase();
  const clauses = [`buyer-country=${country}`];
  if (opts.since) {
    // expert query usa datas no formato YYYYMMDD
    const ymd = opts.since.replace(/-/g, "").slice(0, 8);
    if (/^\d{8}$/.test(ymd)) clauses.push(`publication-date>=${ymd}`);
  }
  return `${clauses.join(" AND ")} SORT BY publication-date DESC`;
}

/** Faz um POST à Search API do TED com timeout + retry em 5xx/timeout. */
async function fetchPage(
  query: string,
  iterationNextToken: string | null,
): Promise<Record<string, unknown>> {
  const body: Record<string, unknown> = {
    query,
    fields: FIELDS,
    limit: PAGE_LIMIT,
    paginationMode: "ITERATION",
  };
  if (iterationNextToken) body.iterationNextToken = iterationNextToken;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
    try {
      const res = await fetch(TED_SEARCH_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0 Mountain/1.0 (+anti-corruption OSINT)",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.status >= 500 || res.status === 429) {
        throw new Error(`TED HTTP ${res.status}`);
      }
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new Error(`TED HTTP ${res.status} — ${text.slice(0, 200)}`);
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

/** Mapeia + upserta os notices de uma página. Tolerante a erros por linha. */
async function ingestPage(
  page: Record<string, unknown>,
): Promise<{ upserted: number; skipped: number }> {
  const list = Array.isArray(page.notices) ? (page.notices as Record<string, unknown>[]) : [];
  const buffer: TedNotice[] = [];
  let skipped = 0;
  for (const rec of list) {
    try {
      buffer.push(mapTedNotice(rec));
    } catch (err) {
      skipped++;
      if (skipped === 1) {
        console.warn("[TED] notice skipped:", (err as any)?.message ?? err);
      }
    }
  }
  const upserted = await upsertTedNotices(buffer);
  return { upserted, skipped };
}

/**
 * Ingestão de notices do TED para compradores de um país (default PT).
 * Tolerante: erros individuais não derrubam a corrida.
 */
export async function ingestTed(opts: IngestTedOpts = {}): Promise<IngestTedResult> {
  const maxPages = opts.maxPages ?? DEFAULT_MAX_PAGES;
  let totalNotices = 0;
  let totalSkipped = 0;
  let pagesDone = 0;
  let total: number | null = null;

  // ── Caminho de teste: páginas injetadas (sem rede) ──────────────────────────
  if (opts.pages) {
    for (const page of opts.pages) {
      if (total == null && page.totalNoticeCount != null) {
        total = Number(page.totalNoticeCount);
      }
      const { upserted, skipped } = await ingestPage(page);
      totalNotices += upserted;
      totalSkipped += skipped;
      pagesDone++;
    }
    return { notices: totalNotices, skipped: totalSkipped, pages: pagesDone, total };
  }

  // ── Caminho real: scroll via iterationNextToken ─────────────────────────────
  const query = buildTedQuery(opts);
  console.log(`[TED] query: ${query}`);
  let token: string | null = null;

  for (let p = 0; p < maxPages; p++) {
    let page: Record<string, unknown>;
    try {
      page = await fetchPage(query, token);
    } catch (err) {
      console.warn(`[TED] página ${p + 1} falhou:`, (err as any)?.message ?? err);
      break; // aborta a corrida mas devolve o que já foi ingerido
    }

    if (total == null && page.totalNoticeCount != null) {
      total = Number(page.totalNoticeCount);
      console.log(`[TED] totalNoticeCount=${total}`);
    }

    const list = Array.isArray(page.notices) ? page.notices : [];
    if (list.length === 0) break;

    // archiveRaw — grava o JSON cru da página
    try {
      const fileName = `ted-${(opts.country ?? "PRT").toLowerCase()}-${new Date()
        .toISOString()
        .slice(0, 10)}-p${String(p + 1).padStart(3, "0")}.json`;
      await archiveRaw(
        { source: SOURCE_NAME, kind: "json", fileName, url: TED_SEARCH_URL, meta: { query, page: p + 1 } },
        Buffer.from(JSON.stringify(page)),
      );
    } catch (err) {
      console.warn("[TED] archiveRaw falhou (continua):", (err as any)?.message ?? err);
    }

    const { upserted, skipped } = await ingestPage(page);
    totalNotices += upserted;
    totalSkipped += skipped;
    pagesDone++;

    token = typeof page.iterationNextToken === "string" ? page.iterationNextToken : null;
    if (!token) break; // sem token => última página

    await delay(500); // cortesia entre páginas
  }

  console.log(
    `[TED] concluído — ${totalNotices} notices, ${totalSkipped} skipped, ${pagesDone} páginas`,
  );
  return { notices: totalNotices, skipped: totalSkipped, pages: pagesDone, total };
}
