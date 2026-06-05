/**
 * Parsers/mappers PUROS (zero IO, zero rede, zero BD) para notícias estruturadas.
 * Importa apenas `node:crypto` (id determinístico) — nada de repo/* ou db/*.
 *
 * Dois mappers:
 *   • mapPublicoArticle — item da API publico.pt (/api/list/<seccao>).
 *   • mapWpPost         — post WordPress REST (/wp-json/wp/v2/posts), reutilizável
 *     para QUALQUER site WordPress (eco.sapo.pt e outros).
 *
 * Ambos produzem o mesmo tipo de domínio `NewsArticle` (espelha news_articles).
 * O id é sha256(source|url) truncado a 32 hex → upsert idempotente por (fonte,url).
 */

import { createHash } from "node:crypto";

// ── tipo de domínio (espelha a linha de news_articles) ──────────────────────────

export interface NewsArticle {
  id: string;
  source: string;
  title: string;
  url: string;
  publishedAt: string | null; // ISO 8601 (ou null se não parseável)
  section: string | null;
  type: string | null;
  authors: string[];
  tags: string[];
  summary: string | null;
  body: string | null;
  paywalled: boolean;
  raw: Record<string, unknown>;
}

// ── helpers puros ───────────────────────────────────────────────────────────────

/** id determinístico: sha256(source|url) truncado a 32 hex (128 bits). */
export function articleId(source: string, url: string): string {
  return createHash("sha256").update(`${source}|${url}`).digest("hex").slice(0, 32);
}

/** Trim → string não-vazia ou null. */
function clean(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s || null;
}

/** Remove tags HTML e descodifica entidades comuns; colapsa espaços. */
export function stripHtml(html: unknown): string | null {
  if (html == null) return null;
  let s = String(html);
  // remove scripts/styles inteiros
  s = s.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, " ");
  // parágrafos/quebras → espaço
  s = s.replace(/<\/?(p|br|div|li|h[1-6])\b[^>]*>/gi, " ");
  // resto das tags
  s = s.replace(/<[^>]+>/g, "");
  // entidades HTML mais comuns
  s = s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;|&#x27;/gi, "'")
    .replace(/&hellip;/gi, "…")
    .replace(/&[a-z]+;/gi, " ");
  s = s.replace(/\s+/g, " ").trim();
  return s || null;
}

/**
 * Normaliza uma data para ISO 8601. Aceita já-ISO (com/sem timezone) e devolve
 * null se não parseável. Datas WordPress vêm sem 'Z' (hora local do site); para
 * essas usar antes `wpDateToIso` (date_gmt). Aqui mantemos o offset se existir.
 */
export function toIso(v: unknown): string | null {
  const s = clean(v);
  if (!s) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

/**
 * Converte uma data WordPress GMT ("2026-06-05T07:19:12", sem sufixo Z) em ISO UTC.
 * O WP REST devolve `date_gmt` já em UTC mas sem 'Z' — anexamos 'Z' antes de parsear.
 */
export function wpDateToIso(dateGmt: unknown, dateLocal?: unknown): string | null {
  const g = clean(dateGmt);
  if (g) {
    const withZ = /[zZ]|[+-]\d{2}:?\d{2}$/.test(g) ? g : `${g}Z`;
    const d = new Date(withZ);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  // Fallback: data local (assume offset embutido ou interpretação do runtime).
  return toIso(dateLocal);
}

/** Dedup preservando ordem; remove vazios/null. */
function uniqStrings(arr: Array<string | null | undefined>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const v of arr) {
    const s = v == null ? "" : String(v).trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

// ── publico.pt ──────────────────────────────────────────────────────────────────

const PUBLICO_SOURCE = "publico.pt";

export interface PublicoAuthor {
  nome?: string | null;
  slug?: string | null;
  [k: string]: unknown;
}
export interface PublicoTag {
  nome?: string | null;
  slug?: string | null;
  [k: string]: unknown;
}
export interface PublicoArticle {
  id?: number | string | null;
  titulo?: string | null;
  tituloNoticia?: string | null;
  descricao?: string | null;
  lead?: string | null;
  texto?: string | null;
  url?: string | null;
  fullUrl?: string | null;
  shareUrl?: string | null;
  data?: string | null;
  dataActualizacao?: string | null;
  rubrica?: string | null;
  tipo?: string | null;
  isClosed?: boolean | null;
  isOpinion?: boolean | null;
  autores?: PublicoAuthor[] | null;
  tags?: PublicoTag[] | null;
  [k: string]: unknown;
}

/**
 * Mapeia um artigo da API publico.pt → NewsArticle.
 * `section` opcional sobrepõe a rubrica (ex: a secção do endpoint /politica).
 * Puro. Devolve null se faltar o essencial (título E url), o que tornaria a
 * linha impossível de identificar.
 */
export function mapPublicoArticle(
  art: PublicoArticle,
  section?: string | null,
): NewsArticle | null {
  const url = clean(art.fullUrl) ?? clean(art.url) ?? clean(art.shareUrl);
  const title = clean(art.titulo) ?? clean(art.tituloNoticia);
  if (!url || !title) return null;

  const authors = uniqStrings((art.autores ?? []).map((a) => clean(a?.nome)));
  const tags = uniqStrings((art.tags ?? []).map((t) => clean(t?.nome)));

  // tipo OPINIAO derivado também de isOpinion quando o tipo não o diz.
  let type = clean(art.tipo);
  if (!type && art.isOpinion === true) type = "OPINIAO";

  return {
    id: articleId(PUBLICO_SOURCE, url),
    source: PUBLICO_SOURCE,
    title,
    url,
    publishedAt: toIso(art.data),
    section: clean(section) ?? clean(art.rubrica),
    type,
    authors,
    tags,
    summary: clean(art.descricao) ?? clean(art.lead),
    body: stripHtml(art.texto),
    paywalled: art.isClosed === true,
    raw: art as Record<string, unknown>,
  };
}

/** Mapeia uma lista (resposta /api/list/<seccao>) → NewsArticle[] (descarta inválidos). */
export function mapPublicoList(
  items: unknown,
  section?: string | null,
): NewsArticle[] {
  const arr = Array.isArray(items) ? (items as PublicoArticle[]) : [];
  const out: NewsArticle[] = [];
  for (const it of arr) {
    const a = mapPublicoArticle(it, section);
    if (a) out.push(a);
  }
  return out;
}

// ── WordPress REST (genérico — eco.sapo.pt e qualquer site WP) ──────────────────

export interface WpRendered {
  rendered?: string | null;
  [k: string]: unknown;
}
export interface WpPost {
  id?: number | string | null;
  date?: string | null;
  date_gmt?: string | null;
  link?: string | null;
  guid?: WpRendered | null;
  slug?: string | null;
  type?: string | null;
  status?: string | null;
  title?: WpRendered | null;
  content?: WpRendered | null;
  excerpt?: WpRendered | null;
  author?: number | string | null;
  tags?: Array<number | string> | null;
  categories?: Array<number | string> | null;
  _embedded?: {
    author?: Array<{ name?: string | null; [k: string]: unknown }> | null;
    ["wp:term"]?: Array<Array<{ name?: string | null; taxonomy?: string | null; [k: string]: unknown }>> | null;
    [k: string]: unknown;
  } | null;
  [k: string]: unknown;
}

/** Extrai nomes de autores de `_embedded.author` (quando presente via _embed). */
function wpAuthors(post: WpPost): string[] {
  const emb = post._embedded?.author;
  if (!Array.isArray(emb)) return [];
  return uniqStrings(emb.map((a) => clean(a?.name)));
}

/**
 * Extrai nomes de etiquetas de `_embedded["wp:term"]`. Os grupos incluem várias
 * taxonomias (category, post_tag, …); recolhemos os nomes de post_tag e category
 * (ambos úteis como "tags" temáticas), preservando ordem e deduplicando.
 */
function wpTerms(post: WpPost): string[] {
  const groups = post._embedded?.["wp:term"];
  if (!Array.isArray(groups)) return [];
  const names: Array<string | null> = [];
  for (const group of groups) {
    if (!Array.isArray(group)) continue;
    for (const t of group) {
      const tax = clean(t?.taxonomy);
      if (tax && tax !== "post_tag" && tax !== "category") continue;
      names.push(clean(t?.name));
    }
  }
  return uniqStrings(names);
}

/**
 * Mapeia um post WordPress REST → NewsArticle. Funciona para QUALQUER site WP.
 * `source` é o host/identificador da publicação (ex: "eco.sapo.pt").
 * Resolve autores/tags a partir de `_embedded` (quando o fetch usou `_embed`);
 * caso contrário ficam vazios (os IDs ficam preservados em `raw`).
 * Puro. Devolve null se faltar o essencial (título E link/url).
 */
export function mapWpPost(post: WpPost, source: string): NewsArticle | null {
  const url = clean(post.link) ?? clean(post.guid?.rendered);
  const title = stripHtml(post.title?.rendered);
  if (!url || !title) return null;

  return {
    id: articleId(source, url),
    source,
    title,
    url,
    publishedAt: wpDateToIso(post.date_gmt, post.date),
    section: null, // WP genérico não tem secção dedicada; categorias entram em tags
    type: clean(post.type), // normalmente "post"
    authors: wpAuthors(post),
    tags: wpTerms(post),
    summary: stripHtml(post.excerpt?.rendered),
    body: stripHtml(post.content?.rendered),
    paywalled: false, // WP REST público não expõe paywall de forma fiável
    raw: post as Record<string, unknown>,
  };
}

/** Mapeia uma resposta /wp-json/wp/v2/posts (array) → NewsArticle[] (descarta inválidos). */
export function mapWpPosts(posts: unknown, source: string): NewsArticle[] {
  const arr = Array.isArray(posts) ? (posts as WpPost[]) : [];
  const out: NewsArticle[] = [];
  for (const p of arr) {
    const a = mapWpPost(p, source);
    if (a) out.push(a);
  }
  return out;
}
