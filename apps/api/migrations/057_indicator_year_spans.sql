-- Resumo por indicador: evita count(DISTINCT period_year) GROUP BY em ~40M linhas.
-- Mantido incrementalmente em upsertIndicatorValues; backfill inicial via script.

CREATE TABLE IF NOT EXISTS indicator_year_spans (
  indicator_id  text PRIMARY KEY REFERENCES indicators(id) ON DELETE CASCADE,
  y0            int,
  y1            int,
  year_count    int NOT NULL DEFAULT 0,
  value_rows    bigint NOT NULL DEFAULT 0,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_year_spans_single_year
  ON indicator_year_spans (year_count)
  WHERE year_count = 1;

CREATE INDEX IF NOT EXISTS idx_year_spans_range
  ON indicator_year_spans (y0, y1);

-- Filtro por indicador + ano (stale skip, famílias, bancada)
CREATE INDEX IF NOT EXISTS idx_indvalues_indicator_year
  ON indicator_values (indicator_id, period_year)
  WHERE period_year IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_indicators_source
  ON indicators (source);

-- Catálogo INE: marca séries que precisam re-ingestão multi-ano (além de values_ingested_at)
ALTER TABLE ine_catalog
  ADD COLUMN IF NOT EXISTS needs_full_history_reingest boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_ine_catalog_needs_reingest
  ON ine_catalog (needs_full_history_reingest)
  WHERE needs_full_history_reingest = true;
