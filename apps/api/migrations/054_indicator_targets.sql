-- Observatório Sub-projeto 5 — metas OKR (source_url obrigatório; sem targets da casa).
CREATE TABLE IF NOT EXISTS indicator_targets (
  indicator_id   text NOT NULL,
  region_code    text NOT NULL DEFAULT 'PT',
  period_year    int NOT NULL,
  target_value   double precision NOT NULL,
  target_kind    text NOT NULL CHECK (target_kind IN (
    'oficial_PRR', 'UE_headline', 'SDG', 'programa_governo'
  )),
  source_url     text NOT NULL,
  raw            jsonb NOT NULL DEFAULT '{}'::jsonb,
  ingested_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (indicator_id, region_code, period_year, target_kind)
);

CREATE INDEX IF NOT EXISTS idx_indicator_targets_indicator ON indicator_targets (indicator_id);
