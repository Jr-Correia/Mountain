-- P6 — Catálogo de casos (corrupção/política/financeiros) com período, estado
-- judicial e ligações a entidades/pessoas/partidos. Liga ao poder (quem governava).
CREATE TABLE IF NOT EXISTS cases (
  id           text PRIMARY KEY,          -- ex. 'operacao-marques'
  name         text NOT NULL,
  summary      text,
  start_date   date,                       -- início mediático/dos factos
  end_date     date,                       -- decisão/arquivamento (NULL = em curso)
  status       text,                       -- investigação | acusação | julgamento | condenação | absolvição | arquivado
  tags         text[] NOT NULL DEFAULT '{}',
  entities     text[] NOT NULL DEFAULT '{}',  -- empresas/organismos
  politicians  text[] NOT NULL DEFAULT '{}',  -- pessoas (figuras públicas)
  parties      text[] NOT NULL DEFAULT '{}',
  amount_eur   numeric(16,2),              -- valor alegadamente envolvido (quando estimado)
  sources      jsonb NOT NULL DEFAULT '[]',-- [{title,url}]
  raw          jsonb
);
CREATE INDEX IF NOT EXISTS idx_cases_start  ON cases (start_date);
CREATE INDEX IF NOT EXISTS idx_cases_status ON cases (status);
CREATE INDEX IF NOT EXISTS idx_cases_search ON cases USING gin (
  to_tsvector('portuguese', coalesce(name,'') || ' ' || coalesce(summary,''))
);
