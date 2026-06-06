-- Catálogo de indicadores INE (espelho automático do xml_indic.jsp)
-- Permite harvesting massivo (~10 000 indicadores) sem curação manual.

CREATE TABLE IF NOT EXISTS ine_catalog (
  varcd             text        PRIMARY KEY,
  theme             text,
  subtheme          text,
  title             text,
  geo_level         text,
  periodicity       text,
  last_period       text,
  updated_date      date,
  json_dataset_url  text,
  raw               jsonb       NOT NULL,
  harvested_at      timestamptz NOT NULL DEFAULT now(),
  values_ingested_at timestamptz,
  value_count       int
);

CREATE INDEX IF NOT EXISTS idx_ine_catalog_theme   ON ine_catalog (theme);
CREATE INDEX IF NOT EXISTS idx_ine_catalog_pending ON ine_catalog (values_ingested_at);
