-- Notícias estruturadas (texto integral + autores + tags) de fontes de imprensa PT.
-- Objetivo anti-corrupção: capturar menções a entidades/pessoas em notícias com
-- contexto temporal, para cruzar com `entities.name` / `politicians.name` (texto) e
-- com o eixo temporal (`published_at` ↔ governos/mandatos via "quem governava").
--
-- Fontes (verificadas ao vivo 2026-06-05):
--   • publico.pt — GET /api/list/<seccao> (ultimas|politica|economia|local): array
--     JSON de artigos com titulo, descricao, url/fullUrl, data (ISO), rubrica, tipo
--     (NOTICIA/ENTREVISTA/OPINIAO/...), autores[] (aninhado), tags[] (aninhado),
--     isClosed (paywall). Parser dedicado (mapPublicoArticle).
--   • eco.sapo.pt — GET /wp-json/wp/v2/posts (WordPress REST padrão): title/content/
--     excerpt .rendered, date, author, tags, _embedded (nomes resolvidos via _embed).
--     Adaptador REUTILIZÁVEL wpJsonFetch para QUALQUER site WordPress (mapWpPost).
--
-- Chave primária: sha256(source|url) truncado a 32 hex (128 bits). O mesmo artigo
-- (mesma fonte + url) mapeia sempre para a mesma linha → upsert idempotente.

CREATE TABLE IF NOT EXISTS news_articles (
  id            text PRIMARY KEY,            -- sha256(source|url) truncado a 32 hex
  source        text NOT NULL,               -- ex: 'publico.pt', 'eco.sapo.pt'
  title         text NOT NULL,
  url           text NOT NULL,               -- URL canónico do artigo
  published_at  timestamptz,                 -- data de publicação (ISO normalizado)
  section       text,                        -- rubrica/secção (ex: 'Política', 'Economia')
  type          text,                        -- NOTICIA | ENTREVISTA | OPINIAO | post | ...
  authors       text[] NOT NULL DEFAULT '{}',-- nomes dos autores (aninhado/resolvido)
  tags          text[] NOT NULL DEFAULT '{}',-- etiquetas/temas (nomes)
  summary       text,                        -- descrição / excerpt
  body          text,                        -- texto integral (quando disponível)
  paywalled     boolean NOT NULL DEFAULT false, -- artigo fechado/pago (publico isClosed)
  raw           jsonb NOT NULL,              -- item integral da fonte (preservação máxima)
  ingested_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_news_articles_source       ON news_articles (source);
CREATE INDEX IF NOT EXISTS idx_news_articles_published_at ON news_articles (published_at);
CREATE INDEX IF NOT EXISTS idx_news_articles_type         ON news_articles (type);
CREATE INDEX IF NOT EXISTS idx_news_articles_authors      ON news_articles USING gin (authors);
CREATE INDEX IF NOT EXISTS idx_news_articles_tags         ON news_articles USING gin (tags);

-- Índice GIN de FTS (português) sobre título + sumário, para procurar menções de
-- entidades/pessoas. Indexa só title||summary (campos sempre presentes e curtos);
-- o body pode ser nulo/grande e é pesquisável via ILIKE quando necessário.
CREATE INDEX IF NOT EXISTS idx_news_articles_fts ON news_articles USING gin (
  to_tsvector('portuguese', coalesce(title,'') || ' ' || coalesce(summary,'')));
