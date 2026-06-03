CREATE TABLE IF NOT EXISTS contracts (
  id                          text PRIMARY KEY,
  source                      text NOT NULL,
  publication_date            date,
  signing_date                date,
  contract_type               text,
  procedure_type              text,
  contracting_authority       text,
  contracting_authority_nif   text,
  contractor                  text,
  contractor_nif              text,
  object_description          text,
  cpv                         text,
  value_eur                   numeric(16,2),
  execution_location          text,
  raw                         jsonb NOT NULL,
  ingested_at                 timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contracts_procedure ON contracts (procedure_type);
CREATE INDEX IF NOT EXISTS idx_contracts_authority ON contracts (contracting_authority);
CREATE INDEX IF NOT EXISTS idx_contracts_value     ON contracts (value_eur);
CREATE INDEX IF NOT EXISTS idx_contracts_pubdate   ON contracts (publication_date);
CREATE INDEX IF NOT EXISTS idx_contracts_search ON contracts USING gin (
  to_tsvector('portuguese',
    coalesce(object_description,'') || ' ' ||
    coalesce(contracting_authority,'') || ' ' ||
    coalesce(contractor,''))
);

CREATE TABLE IF NOT EXISTS ingestion_runs (
  id               bigserial PRIMARY KEY,
  source           text NOT NULL,
  started_at       timestamptz NOT NULL DEFAULT now(),
  finished_at      timestamptz,
  records_seen     int DEFAULT 0,
  records_upserted int DEFAULT 0,
  status           text DEFAULT 'running',
  error            text
);
