/**
 * Adaptador REUTILIZÁVEL para a API WordPress REST (`/wp-json/wp/v2/posts`).
 * Funciona para QUALQUER site WordPress (eco.sapo.pt, observador.pt/wp-*, etc.).
 *
 * `wpJsonFetch(baseUrl, { perPage, pages })`:
 *   • pagina sequencialmente (page=1..N) com `per_page` configurável;
 *   • pede `_embed=author,wp:term` para resolver nomes de autores/etiquetas;
 *   • aplica timeout por pedido (AbortSignal) e um delay educado entre páginas;
 *   • devolve os posts crus (WpPost[]) — o mapeamento puro fica em parse.ts.
 *
 * NÃO toca em BD nem em ficheiros: é só rede. O conector é que arquiva/mapeia.
 */

import type { WpPost } from "./parse";

export interface WpJsonFetchOpts {
  /** Posts por página (default 100, máximo aceite pela maioria dos sites WP). */
  perPage?: number;
  /** Nº de páginas a percorrer (default 1). */
  pages?: number;
  /** Página inicial (default 1). */
  startPage?: number;
  /** Incluir `_embed=author,wp:term` para resolver nomes (default true). */
  embed?: boolean;
  /** Timeout por pedido em ms (default 30000). */
  timeoutMs?: number;
  /** Delay entre páginas em ms (default 500). Educado com o servidor. */
  delayMs?: number;
  /** User-Agent a enviar. */
  userAgent?: string;
  /** Injeção de fetch para testes (assinatura de globalThis.fetch). */
  fetchImpl?: typeof fetch;
  /** Hook de pausa injetável para testes (default setTimeout). */
  sleepImpl?: (ms: number) => Promise<void>;
  /**
   * Hook chamado com os bytes crus de CADA página (para arquivo cru no conector).
   * Recebe (page, url, bytes). Erros aqui não interrompem a paginação.
   */
  onPage?: (page: number, url: string, bytes: Buffer) => void | Promise<void>;
}

const DEFAULT_UA =
  "Mozilla/5.0 (compatible; MountainResearchBot/1.0; +anti-corruption OSINT)";

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Constrói o URL de uma página de posts WP. */
export function buildWpPostsUrl(
  baseUrl: string,
  page: number,
  perPage: number,
  embed: boolean,
): string {
  // Normaliza: aceita base com ou sem o caminho /wp-json/wp/v2/posts.
  const trimmed = baseUrl.replace(/\/+$/, "");
  const root = /\/wp-json\/wp\/v2\/posts$/.test(trimmed)
    ? trimmed
    : `${trimmed}/wp-json/wp/v2/posts`;
  const u = new URL(root);
  u.searchParams.set("per_page", String(perPage));
  u.searchParams.set("page", String(page));
  if (embed) u.searchParams.set("_embed", "author,wp:term");
  return u.toString();
}

export interface WpJsonFetchResult {
  posts: WpPost[];
  pagesFetched: number;
  /** Páginas que falharam (HTTP != 2xx, timeout, ou JSON inválido). */
  failedPages: number[];
}

/**
 * Busca posts de um site WordPress, paginando. Tolerante: uma página que falha
 * (404 = fim das páginas, 5xx, timeout, JSON inválido) NÃO interrompe — pára na
 * primeira página vazia/404 (fim natural) e continua nas restantes falhas.
 * Nunca lança por erro de rede esperado.
 */
export async function wpJsonFetch(
  baseUrl: string,
  opts: WpJsonFetchOpts = {},
): Promise<WpJsonFetchResult> {
  const perPage = opts.perPage ?? 100;
  const pages = opts.pages ?? 1;
  const startPage = opts.startPage ?? 1;
  const embed = opts.embed ?? true;
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const delayMs = opts.delayMs ?? 500;
  const ua = opts.userAgent ?? DEFAULT_UA;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleepImpl ?? defaultSleep;

  const posts: WpPost[] = [];
  const failedPages: number[] = [];
  let pagesFetched = 0;

  for (let i = 0; i < pages; i++) {
    const page = startPage + i;
    if (i > 0) await sleep(delayMs);

    const url = buildWpPostsUrl(baseUrl, page, perPage, embed);
    let bytes: Buffer | null = null;
    try {
      const res = await fetchImpl(url, {
        headers: { "User-Agent": ua, Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      // WP devolve 400/404 quando se pede uma página além do total → fim natural.
      if (res.status === 400 || res.status === 404) {
        break;
      }
      if (!res.ok) {
        console.warn(`[wp-json] HTTP ${res.status} — ${url}`);
        failedPages.push(page);
        continue;
      }
      bytes = Buffer.from(await res.arrayBuffer());
    } catch (err) {
      const name = (err as Error)?.name ?? "";
      const msg = (err as Error)?.message ?? String(err);
      console.warn(`[wp-json] erro página ${page}: ${name} ${msg}`);
      failedPages.push(page);
      continue;
    }

    let pagePosts: WpPost[];
    try {
      const parsed = JSON.parse(bytes.toString("utf8"));
      pagePosts = Array.isArray(parsed) ? (parsed as WpPost[]) : [];
    } catch {
      console.warn(`[wp-json] resposta não-JSON na página ${page} — ignorada`);
      failedPages.push(page);
      continue;
    }

    // Hook de arquivo cru (não bloqueia a paginação se falhar).
    if (opts.onPage) {
      try {
        await opts.onPage(page, url, bytes);
      } catch (e) {
        console.warn(`[wp-json] onPage falhou (página ${page}): ${(e as any)?.message}`);
      }
    }

    pagesFetched++;
    if (pagePosts.length === 0) break; // fim natural (sem mais posts)
    posts.push(...pagePosts);
  }

  return { posts, pagesFetched, failedPages };
}
