-- Snapshots do Arquivo.pt (arquivo web português). Permite recuperar páginas
-- ELIMINADAS ou ALTERADAS: adjudicações removidas, CVs de dirigentes, estruturas
-- societárias antigas. Alinhado com max-extraction + independência (guardamos os
-- ponteiros para o texto extraído / screenshot, mais o JSON cru completo).
--
-- Fonte: https://arquivo.pt/textsearch (API JSON) + servidor CDX.
-- Cada item da API tem: title, originalURL, linkToArchive, tstamp (YYYYMMDDhhmmss),
-- snippet, linkToExtractedText, linkToScreenshot, digest, mimeType.
--
-- Chave primária: hash determinístico de digest + tstamp (um mesmo conteúdo
-- arquivado no mesmo instante = a mesma linha, independentemente da query que o
-- encontrou). domain é derivado de original_url para joins rápidos por entidade.

CREATE TABLE IF NOT EXISTS web_archive_snapshots (
  id                 text PRIMARY KEY,            -- sha256(digest|tstamp) truncado
  original_url       text NOT NULL,
  domain             text,                        -- host de original_url (ex: cm-porto.pt)
  archive_url        text,                        -- linkToArchive (wayback)
  tstamp             text NOT NULL,               -- YYYYMMDDhhmmss (instante do snapshot)
  snapshot_date      date,                        -- tstamp truncado a dia (para filtros/índices)
  title              text,
  snippet            text,
  extracted_text_url text,                        -- linkToExtractedText
  screenshot_url     text,                        -- linkToScreenshot
  digest             text,                        -- digest do conteúdo (dedup nativo do arquivo)
  mime_type          text,
  query              text,                        -- query de pesquisa que descobriu este snapshot
  raw                jsonb NOT NULL,              -- item integral da API (preservação máxima)
  ingested_at        timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_web_archive_domain  ON web_archive_snapshots (domain);
CREATE INDEX IF NOT EXISTS idx_web_archive_tstamp  ON web_archive_snapshots (tstamp);
CREATE INDEX IF NOT EXISTS idx_web_archive_date    ON web_archive_snapshots (snapshot_date);
CREATE INDEX IF NOT EXISTS idx_web_archive_query   ON web_archive_snapshots (query);
CREATE INDEX IF NOT EXISTS idx_web_archive_digest  ON web_archive_snapshots (digest);
CREATE INDEX IF NOT EXISTS idx_web_archive_search  ON web_archive_snapshots USING gin (
  to_tsvector('portuguese', coalesce(title,'') || ' ' || coalesce(snippet,'')));
