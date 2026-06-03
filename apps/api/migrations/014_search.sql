-- Pesquisa global rápida: índice trigram para ILIKE por nome de entidade
-- (substring sobre 200k+ entidades sem seq scan).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_entities_name_trgm ON entities USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_entities_nif_prefix ON entities (nif text_pattern_ops);
