-- Atos do Diário da República (dump aberto dre.tretas.org). Foco em nomeações/
-- exonerações/despachos/concursos. full_text preservado para NLP/ligação futura.
--
-- Fonte: https://dre.tretas.org/about/ — dump SQLite (~1.4 GB comprimido, ~10 GB descomprimido)
-- Formato: dreapp_document (metadados) + dreapp_documenttext (texto integral)
-- Chave nativa: dre_key (ex: "20240102@s1") → usada como id primário.
-- ELI: calculado como /eli/{type}/{number}/{date} quando disponível.

CREATE TABLE IF NOT EXISTS legal_acts (
  id          text PRIMARY KEY,
  eli         text,
  type        text,
  number      text,
  date        date,
  series      text,
  issuer      text,
  summary     text,
  full_text   text,
  url         text,
  raw         jsonb NOT NULL,
  ingested_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_legal_acts_date   ON legal_acts (date);
CREATE INDEX IF NOT EXISTS idx_legal_acts_type   ON legal_acts (type);
CREATE INDEX IF NOT EXISTS idx_legal_acts_eli    ON legal_acts (eli);
CREATE INDEX IF NOT EXISTS idx_legal_acts_search ON legal_acts USING gin (
  to_tsvector('portuguese', coalesce(summary,'') || ' ' || coalesce(issuer,'')));
