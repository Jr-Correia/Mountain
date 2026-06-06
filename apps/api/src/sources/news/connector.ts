/**
 * Conector de notícias estruturadas — captura notícias PT com autores/tags/texto
 * integral para cruzar menções de entidades/pessoas (contexto anti-corrupção).
 *
 * Fontes configuradas:
 *   • publico.pt — GET /api/list/<seccao> (ultimas|politica|economia|local).
 *     Parser dedicado mapPublicoArticle.
 *   • eco.sapo.pt — WordPress REST via adaptador REUTILIZÁVEL wpJsonFetch +
 *     mapWpPost. O mesmo caminho serve qualquer outro site WordPress.
 *
 * Por fonte: fetch (com timeout) → archiveRaw (JSON cru) → map → upsert.
 * Tolerante: a falha de uma fonte NÃO interrompe as outras. Delay educado entre
 * pedidos. Sem limites de taxa agressivos, mas mantemos delays curtos.
 */

import { archiveRaw } from "../../repo/source-files";
import { upsertNewsArticles } from "../../repo/news-articles";
import {
  mapPublicoList,
  mapWpPosts,
  type NewsArticle,
} from "./parse";
import { wpJsonFetch } from "./wp-json";

// ── constantes públicas ─────────────────────────────────────────────────────────

const SOURCE_NAME = "news";
const PUBLICO_SOURCE = "publico.pt";
export const PUBLICO_LIST_BASE = "https://www.publico.pt/api/list";

/** Secções publico.pt a recolher (com a etiqueta de secção legível). */
export const PUBLICO_SECTIONS: Array<{ path: string; section: string }> = [
  { path: "ultimas", section: "Últimas" },
  { path: "politica", section: "Política" },
  { path: "economia", section: "Economia" },
  { path: "local", section: "Local" },
];

const DEFAULT_UA =
  "Mozilla/5.0 (compatible; MountainResearchBot/1.0; +anti-corruption OSINT)";

/** Delay educado entre pedidos (ms). */
export const DEFAULT_DELAY_MS = 800;

// ── tipos ─────────────────────────────────────────────────────────────────────

export interface WpSourceConfig {
  /** Identificador/host da publicação (ex: "eco.sapo.pt"). Vira `source` na BD. */
  source: string;
  /** Base do site WP (com ou sem /wp-json/wp/v2/posts). */
  baseUrl: string;
  /** Posts por página (default 100). */
  perPage?: number;
  /** Nº de páginas (default 1). */
  pages?: number;
}

/** Configuração WP por omissão (eco.sapo.pt). */
export const DEFAULT_WP_SOURCES: WpSourceConfig[] = [
  { source: "eco.sapo.pt", baseUrl: "https://eco.sapo.pt", perPage: 100, pages: 1 },
];

export interface IngestNewsOpts {
  /** Secções publico.pt (default PUBLICO_SECTIONS). */
  publicoSections?: Array<{ path: string; section: string }>;
  /** Fontes WordPress (default DEFAULT_WP_SOURCES = eco). */
  wpSources?: WpSourceConfig[];
  /** Delay entre pedidos em ms (default 800). */
  delayMs?: number;
  /** Timeout por pedido em ms (default 30000). */
  timeoutMs?: number;
  /** Injeção de fetch para testes (assinatura de globalThis.fetch). */
  fetchImpl?: typeof fetch;
  /** Hook de pausa injetável para testes (default setTimeout). */
  sleepImpl?: (ms: number) => Promise<void>;
}

export interface IngestNewsResult {
  sources: number;
  articlesSeen: number;
  articlesUpserted: number;
  failedSources: string[];
}

// ── helpers internos ────────────────────────────────────────────────────────────

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function safeName(s: string): string {
  return s.replace(/[^\w]+/g, "-").slice(0, 60);
}

/** Arquiva os bytes crus de uma fonte (independência face a terceiros). Tolerante. */
async function archive(
  source: string,
  kind: string,
  url: string,
  bytes: Buffer,
  meta: Record<string, unknown>,
): Promise<void> {
  try {
    const now = new Date();
    await archiveRaw(
      {
        source: SOURCE_NAME,
        kind,
        fileName: `${now.toISOString().slice(0, 10)}-${safeName(source)}-${safeName(kind)}.json`,
        url,
        meta: { ...meta, publication: source },
      },
      bytes,
      now,
    );
  } catch (e) {
    console.warn(`[news] archiveRaw falhou para ${source}: ${(e as any)?.message}`);
  }
}

/** Upsert tolerante; devolve nº de linhas enviadas (0 em erro). */
async function safeUpsert(articles: NewsArticle[], label: string): Promise<number> {
  if (articles.length === 0) return 0;
  try {
    return await upsertNewsArticles(articles);
  } catch (e) {
    console.error(`[news] upsert falhou para ${label}: ${(e as any)?.message}`);
    return 0;
  }
}

// ── publico.pt ──────────────────────────────────────────────────────────────────

async function ingestPublicoSection(
  path: string,
  section: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<{ seen: number; articles: NewsArticle[] } | null> {
  const url = `${PUBLICO_LIST_BASE}/${path}`;
  let bytes: Buffer;
  try {
    const res = await fetchImpl(url, {
      headers: { "User-Agent": DEFAULT_UA, Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      console.warn(`[news] publico /${path} HTTP ${res.status}`);
      return null;
    }
    bytes = Buffer.from(await res.arrayBuffer());
  } catch (err) {
    console.warn(`[news] publico /${path} erro: ${(err as Error)?.message}`);
    return null;
  }

  let json: unknown;
  try {
    json = JSON.parse(bytes.toString("utf8"));
  } catch {
    console.warn(`[news] publico /${path} resposta não-JSON`);
    return null;
  }

  await archive(PUBLICO_SOURCE, `publico-${path}`, url, bytes, { section, path });

  const articles = mapPublicoList(json, section);
  const seen = Array.isArray(json) ? (json as unknown[]).length : 0;
  return { seen, articles };
}

// ── ingestão principal ──────────────────────────────────────────────────────────

/**
 * Ingere notícias de todas as fontes configuradas. Tolerante por fonte.
 * publico (por secção) + WordPress (por fonte). Cada artigo: já vem mapeado dos
 * parsers puros; aqui só fazemos fetch → archiveRaw → upsert, com delay entre
 * pedidos.
 */
export async function ingestNewsArticles(
  opts: IngestNewsOpts = {},
): Promise<IngestNewsResult> {
  const publicoSections = opts.publicoSections ?? PUBLICO_SECTIONS;
  const wpSources = opts.wpSources ?? DEFAULT_WP_SOURCES;
  const delayMs = opts.delayMs ?? DEFAULT_DELAY_MS;
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleepImpl ?? defaultSleep;

  let articlesSeen = 0;
  let articlesUpserted = 0;
  const failedSources: string[] = [];
  let requestIdx = 0;
  let sourcesProcessed = 0;

  // ── publico.pt (uma "fonte lógica", várias secções) ──
  for (const { path, section } of publicoSections) {
    if (requestIdx > 0) await sleep(delayMs);
    requestIdx++;
    const label = `publico.pt/${path}`;
    const got = await ingestPublicoSection(path, section, fetchImpl, timeoutMs);
    if (!got) {
      failedSources.push(label);
      continue;
    }
    articlesSeen += got.seen;
    articlesUpserted += await safeUpsert(got.articles, label);
    sourcesProcessed++;
    console.log(`[news] ${label} — ${got.articles.length} artigos`);
  }

  // ── WordPress (eco e quaisquer outros) via adaptador reutilizável ──
  for (const cfg of wpSources) {
    if (requestIdx > 0) await sleep(delayMs);
    requestIdx++;
    const label = cfg.source;
    try {
      const { posts, failedPages } = await wpJsonFetch(cfg.baseUrl, {
        perPage: cfg.perPage ?? 100,
        pages: cfg.pages ?? 1,
        timeoutMs,
        delayMs,
        userAgent: DEFAULT_UA,
        fetchImpl,
        sleepImpl: sleep,
        onPage: (page, url, bytes) =>
          archive(cfg.source, `wp-posts-p${page}`, url, bytes, { page }),
      });
      if (posts.length === 0 && failedPages.length > 0) {
        failedSources.push(label);
        continue;
      }
      const articles = mapWpPosts(posts, cfg.source);
      articlesSeen += posts.length;
      articlesUpserted += await safeUpsert(articles, label);
      sourcesProcessed++;
      console.log(`[news] ${label} — ${articles.length} artigos (${failedPages.length} páginas falhadas)`);
    } catch (e) {
      console.error(`[news] fonte WP ${label} falhou: ${(e as any)?.message}`);
      failedSources.push(label);
    }
  }

  console.log(
    `[news] concluído — fontes=${sourcesProcessed}, vistos=${articlesSeen}, upserted=${articlesUpserted}, falhas=${failedSources.length}`,
  );

  return {
    sources: sourcesProcessed,
    articlesSeen,
    articlesUpserted,
    failedSources,
  };
}
