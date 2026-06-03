-- P1/justiça — Jurisprudência (acórdãos dos tribunais superiores, ex. DGSI).
-- Foco em crimes de corrupção/peculato/prevaricação/tráfico de influência.
CREATE TABLE IF NOT EXISTS jurisprudence (
  id           text PRIMARY KEY,          -- nº de processo ou hash estável
  court        text,                       -- STJ | TRL | TRP | TRC | TRE | TRG | STA | TC
  process_num  text,
  date         date,
  descriptors  text[] NOT NULL DEFAULT '{}',  -- descritores do acórdão
  crime_tags   text[] NOT NULL DEFAULT '{}',  -- corrupção | peculato | prevaricação | ...
  summary      text,                       -- sumário
  url          text,
  raw          jsonb NOT NULL,
  ingested_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_juris_court  ON jurisprudence (court);
CREATE INDEX IF NOT EXISTS idx_juris_date   ON jurisprudence (date);
CREATE INDEX IF NOT EXISTS idx_juris_search ON jurisprudence USING gin (
  to_tsvector('portuguese', coalesce(summary,''))
);
