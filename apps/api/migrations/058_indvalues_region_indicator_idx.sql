-- Catálogo muni: descobrir indicadores com dados num conjunto de region_codes
-- sem varrer indicator_values por indicador (era ~20s por tema em Águeda).
CREATE INDEX IF NOT EXISTS idx_indvalues_region_indicator
  ON indicator_values (region_code, indicator_id)
  WHERE period_year IS NOT NULL;
