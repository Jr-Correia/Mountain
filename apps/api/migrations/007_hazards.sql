-- P4 — Suporte a catástrofes/risco sobre a tabela 'events': histórico profundo
-- (terramoto de 1755, grandes incêndios, cheias) + mapas de calor e rankings.

-- Distingue eventos históricos curados (seed) dos recolhidos em tempo real.
ALTER TABLE events ADD COLUMN IF NOT EXISTS historic boolean NOT NULL DEFAULT false;

-- Métrica principal do evento, para ranking ("onde ardeu mais", maior magnitude...).
-- Genérica: área ardida (ha), magnitude (Richter), vítimas, custo (EUR)... unidade em metric_unit.
ALTER TABLE events ADD COLUMN IF NOT EXISTS metric_value double precision;
ALTER TABLE events ADD COLUMN IF NOT EXISTS metric_unit  text;

-- Concelho/distrito normalizado, para agregação coroplética (region é texto livre da fonte).
ALTER TABLE events ADD COLUMN IF NOT EXISTS municipality text;
ALTER TABLE events ADD COLUMN IF NOT EXISTS district     text;

CREATE INDEX IF NOT EXISTS idx_events_region        ON events (region);
CREATE INDEX IF NOT EXISTS idx_events_type_occurred ON events (type, occurred_at);
CREATE INDEX IF NOT EXISTS idx_events_municipality  ON events (municipality);
CREATE INDEX IF NOT EXISTS idx_events_district      ON events (district);
CREATE INDEX IF NOT EXISTS idx_events_historic      ON events (historic);
