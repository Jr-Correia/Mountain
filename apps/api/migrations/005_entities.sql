CREATE TABLE IF NOT EXISTS entities (
  id                    text PRIMARY KEY,
  nif                   text,
  name                  text NOT NULL,
  country_code          text,
  country               text,
  num_contracts         int     NOT NULL DEFAULT 0,
  as_contractor_count   int     NOT NULL DEFAULT 0,
  as_contractor_value   numeric(18,2) NOT NULL DEFAULT 0,
  as_authority_count    int     NOT NULL DEFAULT 0,
  as_authority_value    numeric(18,2) NOT NULL DEFAULT 0,
  source                text NOT NULL,
  raw                   jsonb NOT NULL,
  ingested_at           timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_entities_nif         ON entities (nif);
CREATE INDEX IF NOT EXISTS idx_entities_country     ON entities (country_code);
CREATE INDEX IF NOT EXISTS idx_entities_contractor  ON entities (as_contractor_value DESC);
CREATE INDEX IF NOT EXISTS idx_entities_authority   ON entities (as_authority_value DESC);
CREATE INDEX IF NOT EXISTS idx_entities_contracts   ON entities (num_contracts DESC);
CREATE INDEX IF NOT EXISTS idx_entities_search ON entities USING gin (
  to_tsvector('portuguese', coalesce(name,'') || ' ' || coalesce(nif,''))
);
