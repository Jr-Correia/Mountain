// Ingestão de notícias estruturadas (publico.pt + eco.sapo.pt via WordPress REST).
// Captura notícias PT com autores/tags/texto integral para cruzar menções de
// entidades/pessoas (contexto anti-corrupção).
//
// Uso:
//   bun run ingest:news-articles
//   # com override (env):
//   NEWS_WP_PAGES=2 NEWS_DELAY_MS=1000 bun run ingest:news-articles

import { sql } from "./db/client";
import { withLock, cacheInvalidateAll } from "./cache";
import {
  ingestNewsArticles,
  DEFAULT_WP_SOURCES,
  type WpSourceConfig,
} from "./sources/news/connector";

export async function runNewsArticlesIngest() {
  const result = await withLock("ingest:news-articles", 3600, async () => {
    const [run] = await sql`INSERT INTO ingestion_runs (source) VALUES ('news-articles') RETURNING id`;
    try {
      const delayMs = process.env["NEWS_DELAY_MS"]
        ? parseInt(process.env["NEWS_DELAY_MS"], 10)
        : undefined;
      const wpPages = process.env["NEWS_WP_PAGES"]
        ? parseInt(process.env["NEWS_WP_PAGES"], 10)
        : undefined;

      const wpSources: WpSourceConfig[] | undefined = wpPages
        ? DEFAULT_WP_SOURCES.map((s) => ({ ...s, pages: wpPages }))
        : undefined;

      const res = await ingestNewsArticles({ delayMs, wpSources });

      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(),
            records_seen = ${res.articlesSeen},
            records_upserted = ${res.articlesUpserted},
            status = 'done'
        WHERE id = ${run.id}`;

      await cacheInvalidateAll();
      console.log(
        `[ingest:news-articles] concluído — ${res.articlesUpserted} artigos de ${res.sources} fontes ` +
        `(${res.failedSources.length} falhas)`,
      );
      return res;
    } catch (e: any) {
      await sql`
        UPDATE ingestion_runs
        SET finished_at = now(), status = 'error', error = ${String(e?.message ?? e)}
        WHERE id = ${run.id}`;
      throw e;
    }
  });

  if (result === null) {
    console.warn("[ingest:news-articles] outra ingestão já a decorrer — ignorada");
    return null;
  }
  return result;
}

if (import.meta.main) {
  console.log("[ingest:news-articles] a iniciar ingestão de notícias…");
  const res = await runNewsArticlesIngest();
  console.log("[ingest:news-articles] resultado:", res);
  await sql.end();
}
