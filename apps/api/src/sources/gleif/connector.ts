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

/**
 * Teto RÍGIDO da API GLEIF: page[number] × page[size] não pode exceder 10 000
 * ("Deep page-based pagination is not supported beyond 10000 results"). Para
 * países com > 10 000 LEIs (PT tem ~17 900) é preciso PARTICIONAR a query por
 * filtros suportados, mantendo cada balde abaixo deste teto.
 */
const OFFSET_CAP = 10_000;

/**
 * Partição primária: registration.status (valores mutuamente exclusivos, soma =
 * total do país). Para PT cobre tudo exceto ISSUED, que sozinho passa o teto.
 */
const REG_STATUSES = [
  "ISSUED", "LAPSED", "RETIRED", "ANNULLED", "MERGED", "DUPLICATE",
  "TRANSFERRED", "PENDING_TRANSFER", "PENDING_ARCHIVAL", "PENDING_VALIDATION",
];

/**
 * Sub-partição (2.º nível) para baldes > OFFSET_CAP: entity.category (também
 * mutuamente exclusivo). Para PT, ISSUED×category deixa todos os sub-baldes <10k.
 */
const ENTITY_CATEGORIES = [
  "GENERAL", "FUND", "BRANCH", "SOLE_PROPRIETOR",
  "RESIDENT_GOVERNMENT_ENTITY", "INTERNATIONAL_ORGANIZATION",
];

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface IngestGleifOpts {
  /** País do endereço legal (ISO2). Default "PT". */
  country?: string;
  /** Teto de páginas a percorrer numa corrida (por partição). Default 200. */
  maxPages?: number;
  /** Tamanho de página (default 100, máximo da API). */
  pageSize?: number;
  /**
   * Particionar a query por registration.status (+ sub-split por entity.category)
   * para contornar o teto de 10 000 da paginação offset. Default true. A false,
   * usa a corrida single-pass legada (limitada a 10k pela API).
   */
  partition?: boolean;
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

/**
 * Constrói o URL de uma página do GLEIF (filtro por país + paginação).
 * `filters` adiciona filtros extra ANDed (ex.: { "registration.status": "ISSUED" }),
 * usados para particionar países com > 10 000 LEIs.
 */
export function buildGleifUrl(
  country: string,
  pageNumber: number,
  pageSize: number,
  filters: Record<string, string> = {},
): string {
  const params = new URLSearchParams();
  params.set("filter[entity.legalAddress.country]", country.toUpperCase());
  for (const [key, value] of Object.entries(filters)) {
    params.set(`filter[${key}]`, value);
  }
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
 * Pagina e ingere UMA partição (conjunto de filtros) do GLEIF, respeitando o
 * teto de 10 000 da paginação offset. `tag` identifica a partição no log/ficheiro.
 * Devolve contagens + `capped` (true se a partição ainda excede o teto).
 */
async function ingestPartition(
  country: string,
  filters: Record<string, string>,
  pageSize: number,
  maxPages: number,
  tag: string,
): Promise<{ entities: number; skipped: number; pages: number; total: number | null; capped: boolean }> {
  let entities = 0;
  let skipped = 0;
  let pagesDone = 0;
  let total: number | null = null;
  let lastPage: number | null = null;
  let capped = false;

  for (let p = 1; p <= maxPages; p++) {
    const url = buildGleifUrl(country, p, pageSize, filters);
    let page: Record<string, unknown>;
    try {
      page = await fetchPage(url);
    } catch (err) {
      console.warn(`[GLEIF] ${tag} página ${p} falhou:`, (err as any)?.message ?? err);
      break; // aborta esta partição mas devolve o que já foi ingerido
    }

    if (total == null) {
      total = totalOf(page);
      lastPage = lastPageOf(page);
    }

    const list = Array.isArray(page.data) ? page.data : [];
    if (list.length === 0) break;

    // archiveRaw — grava o JSON cru da página (tag evita colisão entre partições)
    try {
      const fileName = `gleif-${country.toLowerCase()}-${tag}-${new Date()
        .toISOString()
        .slice(0, 10)}-p${String(p).padStart(4, "0")}.json`;
      await archiveRaw(
        { source: SOURCE_NAME, kind: "json", fileName, url, meta: { country, filters, page: p } },
        Buffer.from(JSON.stringify(page)),
      );
    } catch (err) {
      console.warn("[GLEIF] archiveRaw falhou (continua):", (err as any)?.message ?? err);
    }

    const { upserted, skipped: sk } = await ingestPage(page);
    entities += upserted;
    skipped += sk;
    pagesDone++;

    if (lastPage != null && p >= lastPage) break; // última página real
    if (p >= maxPages) {
      // atingimos o teto de páginas: marca como truncada se ainda há mais total
      if (total != null && total > maxPages * pageSize) capped = true;
      break;
    }
    await delay(POLITE_DELAY_MS); // cortesia entre páginas
  }

  return { entities, skipped, pages: pagesDone, total, capped };
}

/** Lê apenas o total de uma partição (page[size]=1). null em 0/erro. */
async function fetchPartitionTotal(
  country: string,
  filters: Record<string, string>,
): Promise<number | null> {
  try {
    const head = await fetchPage(buildGleifUrl(country, 1, 1, filters));
    return totalOf(head);
  } catch (err) {
    console.warn(`[GLEIF] total de ${JSON.stringify(filters)} falhou:`, (err as any)?.message ?? err);
    return null;
  }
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

  // ── Caminho real ────────────────────────────────────────────────────────────
  const partition = opts.partition ?? true;
  // Por partição, o nº de páginas nunca pode passar o teto de 10k da API.
  const maxPagesPerPartition = Math.min(maxPages, Math.floor(OFFSET_CAP / pageSize));

  // Modo legado (single-pass): limitado a 10k pela API. Útil para smoke tests ou
  // países pequenos (<10k LEIs) onde não vale a pena particionar.
  if (!partition) {
    console.log(`[GLEIF] a ingerir country=${country} (single-pass, teto ${OFFSET_CAP})`);
    const r = await ingestPartition(country, {}, pageSize, maxPagesPerPartition, "all");
    if (r.capped) {
      console.warn(
        `[GLEIF] ⚠️ single-pass truncado no teto de ${OFFSET_CAP} (total=${r.total}). ` +
        `Usar partition:true para país com >10k LEIs.`,
      );
    }
    console.log(
      `[GLEIF] concluído — ${r.entities} entidades, ${r.skipped} skipped, ${r.pages} páginas (total API=${r.total})`,
    );
    return { entities: r.entities, skipped: r.skipped, pages: r.pages, total: r.total };
  }

  // Modo particionado: contorna o teto de 10k offset partindo por
  // registration.status (e sub-partindo por entity.category onde necessário).
  const grandTotal = await fetchPartitionTotal(country, {});
  console.log(`[GLEIF] modo particionado por registration.status — country=${country}, total API=${grandTotal}`);

  for (const status of REG_STATUSES) {
    const statusTotal = await fetchPartitionTotal(country, { "registration.status": status });
    if (!statusTotal) continue; // 0 registos ou falha → nada a fazer

    if (statusTotal <= OFFSET_CAP) {
      const r = await ingestPartition(country, { "registration.status": status }, pageSize, maxPagesPerPartition, status);
      totalEntities += r.entities;
      totalSkipped += r.skipped;
      pagesDone += r.pages;
    } else {
      // Balde grande (ex.: ISSUED) → 2.º nível por entity.category.
      console.log(`[GLEIF] status=${status} total=${statusTotal} > ${OFFSET_CAP} → sub-split por entity.category`);
      let covered = 0;
      for (const cat of ENTITY_CATEGORIES) {
        const catTotal = await fetchPartitionTotal(country, { "registration.status": status, "entity.category": cat });
        if (!catTotal) continue;
        const r = await ingestPartition(
          country,
          { "registration.status": status, "entity.category": cat },
          pageSize,
          maxPagesPerPartition,
          `${status}-${cat}`,
        );
        totalEntities += r.entities;
        totalSkipped += r.skipped;
        pagesDone += r.pages;
        covered += catTotal;
        if (r.capped) {
          console.warn(
            `[GLEIF] ⚠️ partição ${status}/${cat} (total=${catTotal}) ainda > ${OFFSET_CAP} — ` +
            `truncada; seria preciso um 3.º nível de partição.`,
          );
        }
      }
      // "no silent caps": se as categorias conhecidas não somam o total, avisa.
      if (covered < statusTotal) {
        console.warn(
          `[GLEIF] ⚠️ ${status}: categorias conhecidas cobrem ${covered}/${statusTotal} — ` +
          `${statusTotal - covered} registos fora da lista ENTITY_CATEGORIES.`,
        );
      }
    }
  }

  total = grandTotal;
  const coverage = grandTotal ? ((totalEntities / grandTotal) * 100).toFixed(1) : "?";
  console.log(
    `[GLEIF] concluído (particionado) — ${totalEntities} entidades, ${totalSkipped} skipped, ` +
    `${pagesDone} páginas, cobertura≈${coverage}% de ${grandTotal}`,
  );
  return { entities: totalEntities, skipped: totalSkipped, pages: pagesDone, total };
}
