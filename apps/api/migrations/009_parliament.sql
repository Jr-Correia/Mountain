-- P1 — Iniciativas legislativas do Parlamento (Assembleia da República), dados abertos.
CREATE TABLE IF NOT EXISTS parliament_initiatives (
  id            text PRIMARY KEY,          -- id estável (legislatura+tipo+número)
  legislature   text,                       -- ex. 'XVI'
  number        text,
  type          text,                       -- Projeto de Lei | Proposta de Lei | ...
  title         text NOT NULL,
  author_party  text,
  authors       text[] NOT NULL DEFAULT '{}',
  submitted_at  date,
  status        text,
  url           text,
  raw           jsonb NOT NULL,
  ingested_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_parl_party  ON parliament_initiatives (author_party);
CREATE INDEX IF NOT EXISTS idx_parl_date   ON parliament_initiatives (submitted_at);
CREATE INDEX IF NOT EXISTS idx_parl_search ON parliament_initiatives USING gin (
  to_tsvector('portuguese', coalesce(title,''))
);
