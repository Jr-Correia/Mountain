import { sql } from "../db/client";
import type { NewsArticle } from "../sources/news/parse";

export type { NewsArticle } from "../sources/news/parse";

const CHUNK = 1000;

/**
 * Upsert em lote de notícias estruturadas.
 * Dedupe por id dentro do lote (um bulk INSERT não pode tocar a mesma linha 2×).
 * `published_at` é enviado como string ISO (ou null) — o Postgres faz o cast para
 * timestamptz. Devolve o total de linhas ENVIADAS ao Postgres (após deduplicação).
 */
export async function upsertNewsArticles(articles: NewsArticle[]): Promise<number> {
  if (articles.length === 0) return 0;

  // Dedupe por id (o último vence — alinhado com os restantes repos).
  const byId = new Map<string, NewsArticle>();
  for (const a of articles) byId.set(a.id, a);
  const batch = [...byId.values()];

  let total = 0;
  for (let i = 0; i < batch.length; i += CHUNK) {
    const chunk = batch.slice(i, i + CHUNK);
    const rows = chunk.map((a) => ({
      id: a.id,
      source: a.source,
      title: a.title,
      url: a.url,
      published_at: a.publishedAt ?? null,
      section: a.section ?? null,
      type: a.type ?? null,
      authors: a.authors ?? [],
      tags: a.tags ?? [],
      summary: a.summary ?? null,
      body: a.body ?? null,
      paywalled: a.paywalled ?? false,
      raw: sql.json(a.raw as any),
    }));
    await sql`
      INSERT INTO news_articles ${sql(rows)}
      ON CONFLICT (id) DO UPDATE SET
        source       = EXCLUDED.source,
        title        = EXCLUDED.title,
        url          = EXCLUDED.url,
        published_at = EXCLUDED.published_at,
        section      = EXCLUDED.section,
        type         = EXCLUDED.type,
        authors      = EXCLUDED.authors,
        tags         = EXCLUDED.tags,
        summary      = EXCLUDED.summary,
        body         = EXCLUDED.body,
        paywalled    = EXCLUDED.paywalled,
        raw          = EXCLUDED.raw,
        ingested_at  = now()`;
    total += chunk.length;
  }
  return total;
}

// ── leitura ──────────────────────────────────────────────────────────────────

export async function countNewsArticles(): Promise<number> {
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM news_articles`;
  return count as number;
}

export interface NewsArticleFilter {
  source?: string;
  type?: string;
  q?: string; // pesquisa textual em title/summary
  limit?: number;
}

export async function listNewsArticles(f: NewsArticleFilter = {}) {
  const conds: any[] = [];
  if (f.source) conds.push(sql`source = ${f.source}`);
  if (f.type) conds.push(sql`type = ${f.type}`);
  if (f.q) conds.push(sql`(title ILIKE ${"%" + f.q + "%"} OR summary ILIKE ${"%" + f.q + "%"})`);
  let where = sql``;
  if (conds.length) {
    let w = conds[0];
    for (let i = 1; i < conds.length; i++) w = sql`${w} AND ${conds[i]}`;
    where = sql`WHERE ${w}`;
  }
  const limit = Math.min(f.limit ?? 200, 2000);
  return sql`
    SELECT id, source, title, url, published_at, section, type,
           authors, tags, summary, body, paywalled
    FROM news_articles ${where}
    ORDER BY published_at DESC NULLS LAST, id LIMIT ${limit}`;
}
